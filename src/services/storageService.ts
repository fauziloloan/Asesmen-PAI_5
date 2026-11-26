import { SCHOOL_CONFIG, STORAGE_KEYS } from '../config';
import type { ExamResult, Question, QuestionType } from '../types';

export function broadcastSyncEvent(type: string, payload?: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(STORAGE_KEYS.SYNC_CHANNEL);
      channel.postMessage({ type, ...payload });
      channel.close();
    }
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts
  }
}

export function getEffectiveGasUrl(): string {
  try {
    const custom = localStorage.getItem(STORAGE_KEYS.GAS_URL);
    if (custom && custom.trim().startsWith('http')) {
      return custom.trim();
    }
  } catch {
    // Ignore storage read error
  }
  return SCHOOL_CONFIG.GOOGLE_APPS_SCRIPT_URL;
}

export function saveGasUrl(url: string): void {
  try {
    const clean = url.trim();
    if (clean) {
      localStorage.setItem(STORAGE_KEYS.GAS_URL, clean);
    } else {
      localStorage.removeItem(STORAGE_KEYS.GAS_URL);
    }
  } catch {
    // Ignore storage write error
  }
}

export function loadLocalResults(): ExamResult[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RESULTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExamResult[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalResults(results: ExamResult[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.RESULTS, JSON.stringify(results));
  } catch {
    // Ignore storage write error
  }
}

function normalizeRemoteRecord(row: Record<string, unknown>, index: number): ExamResult {
  const nilai = Number(row.Nilai ?? row.nilai ?? row.score ?? 0);
  const status =
    String(row.Status ?? row.status ?? '') ||
    (nilai >= SCHOOL_CONFIG.KKTP ? 'Lulus' : 'Belum Lulus');

  return {
    id: String(row.id ?? `gs-${index}-${row.Timestamp ?? Date.now()}`),
    timestamp: String(row.Timestamp ?? row.timestamp ?? '-'),
    nama: String(row.Nama ?? row.nama ?? row.studentName ?? 'Tanpa Nama'),
    kelas: String(row.Kelas ?? row.kelas ?? SCHOOL_CONFIG.KELAS),
    noAbsen: String(row['Nomor Absen'] ?? row.noAbsen ?? row.absenNumber ?? '-'),
    tglLahir: String(row['Tanggal Lahir'] ?? row.tglLahir ?? row.birthDate ?? '-'),
    benar: Number(row.Benar ?? row.benar ?? row.correctCount ?? 0),
    salah: Number(row.Salah ?? row.salah ?? row.incorrectCount ?? 0),
    nilai,
    status,
    mataPelajaran: String(
      row['Mata Pelajaran'] ?? row.mataPelajaran ?? row._sheetSource ?? SCHOOL_CONFIG.MATA_PELAJARAN,
    ),
    sekolah: String(row.Sekolah ?? row.sekolah ?? SCHOOL_CONFIG.SEKOLAH),
  };
}

export async function submitExamResult(
  result: ExamResult,
): Promise<{ remoteSynced: boolean; message?: string }> {
  const current = loadLocalResults();
  saveLocalResults([result, ...current.filter((r) => r.id !== result.id)]);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sd2_exam_submitted', { detail: result }));
  }
  broadcastSyncEvent('NEW_SUBMISSION', { studentName: result.nama });

  const gasUrl = getEffectiveGasUrl();
  if (!gasUrl) {
    return { remoteSynced: false, message: 'URL Google Apps Script belum dikonfigurasi.' };
  }

  try {
    const payload = {
      timestamp: result.timestamp,
      studentName: result.nama,
      nama: result.nama,
      className: result.kelas,
      kelas: result.kelas,
      absenNumber: result.noAbsen,
      noAbsen: result.noAbsen,
      birthDate: result.tglLahir,
      tglLahir: result.tglLahir,
      correctCount: result.benar,
      benar: result.benar,
      incorrectCount: result.salah,
      salah: result.salah,
      score: result.nilai,
      nilai: result.nilai,
      status: result.status,
      mataPelajaran: result.mataPelajaran || SCHOOL_CONFIG.MATA_PELAJARAN,
      sekolah: result.sekolah || SCHOOL_CONFIG.SEKOLAH,
    };

    await fetch(gasUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });

    return { remoteSynced: true };
  } catch (err) {
    console.warn('Gagal sinkronisasi hasil ke Google Spreadsheet:', err);
    return {
      remoteSynced: false,
      message: 'Tersimpan lokal, gagal menghubungi Google Spreadsheet.',
    };
  }
}

export async function fetchAllResults(): Promise<{
  results: ExamResult[];
  source: 'remote' | 'local';
}> {
  const local = loadLocalResults();
  const gasUrl = getEffectiveGasUrl();
  if (!gasUrl) {
    return { results: local, source: 'local' };
  }

  try {
    const url = `${gasUrl}${gasUrl.includes('?') ? '&' : '?'}mataPelajaran=ALL&t=${Date.now()}`;
    const response = await fetch(url, { method: 'GET' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const json = (await response.json()) as {
      success?: boolean;
      data?: Array<Record<string, unknown>>;
    };

    if (json && json.success && Array.isArray(json.data)) {
      const remoteNormalized = json.data.map((row, idx) => normalizeRemoteRecord(row, idx));
      const mergedRemote = remoteNormalized.map((remoteItem) => {
        const localMatch = local.find(
          (l) =>
            l.nama.trim().toLowerCase() === remoteItem.nama.trim().toLowerCase() &&
            (l.timestamp === remoteItem.timestamp || l.noAbsen === remoteItem.noAbsen),
        );
        return localMatch
          ? {
              ...remoteItem,
              ...localMatch,
              nilai: remoteItem.nilai,
              status: remoteItem.status,
            }
          : remoteItem;
      });

      const localOnly = local.filter(
        (l) =>
          !mergedRemote.some(
            (r) =>
              r.nama.trim().toLowerCase() === l.nama.trim().toLowerCase() &&
              (r.timestamp === l.timestamp || r.noAbsen === l.noAbsen),
          ),
      );

      return { results: [...localOnly, ...mergedRemote], source: 'remote' };
    }
    throw new Error('Format respon tidak valid');
  } catch {
    return { results: local, source: 'local' };
  }
}

export async function deleteStudentResult(
  timestamp: string,
  nama: string,
  mataPelajaran?: string,
): Promise<void> {
  const updated = loadLocalResults().filter(
    (r) => r.timestamp !== timestamp || r.nama !== nama,
  );
  saveLocalResults(updated);
  broadcastSyncEvent('DATA_DELETED', { nama });

  const gasUrl = getEffectiveGasUrl();
  if (!gasUrl) return;

  try {
    await fetch(gasUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'delete',
        timestamp,
        nama,
        studentName: nama,
        mataPelajaran: mataPelajaran || SCHOOL_CONFIG.MATA_PELAJARAN,
      }),
    });
  } catch {
    // Local already deleted; ignore remote no-cors errors
  }
}

export async function clearAllResults(
  mataPelajaran?: string,
  allSheets = false,
): Promise<{ message: string }> {
  const local = loadLocalResults();
  const next =
    allSheets || !mataPelajaran
      ? []
      : local.filter(
          (r) =>
            (r.mataPelajaran || SCHOOL_CONFIG.MATA_PELAJARAN).toUpperCase() !==
            mataPelajaran.toUpperCase(),
        );
  saveLocalResults(next);
  broadcastSyncEvent('DATA_CLEARED');

  const gasUrl = getEffectiveGasUrl();
  if (!gasUrl) {
    return { message: 'Data lokal berhasil dikosongkan.' };
  }

  try {
    await fetch(gasUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'clearAll',
        mataPelajaran: mataPelajaran || SCHOOL_CONFIG.MATA_PELAJARAN,
        allSheets,
      }),
    });
    return { message: 'Perintah hapus seluruh data telah dikirim ke Google Spreadsheet.' };
  } catch {
    return { message: 'Data lokal dikosongkan, namun sinkronisasi ke Spreadsheet gagal.' };
  }
}

export function formatIndonesianDate(date: Date = new Date()): string {
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function getQuestionTypeLabel(type: QuestionType): string {
  if (type === 'pgk') return 'Pilihan Ganda Kompleks (PGK)';
  if (type === 'pgk_kategori') return 'PGK Kategori (Benar / Salah)';
  return 'Pilihan Ganda (PG)';
}

export function formatCorrectAnswerDisplay(question: Question): string {
  if (question.type === 'pg') {
    return typeof question.correctAnswer === 'string' ? question.correctAnswer : '-';
  }
  if (question.type === 'pgk') {
    return Array.isArray(question.correctAnswer) ? question.correctAnswer.join(', ') : '-';
  }
  if (question.type === 'pgk_kategori' && question.statements) {
    return question.statements
      .map((st, idx) => `P${idx + 1}:${st.correctAnswer ? 'B' : 'S'}`)
      .join(' | ');
  }
  return '-';
}
