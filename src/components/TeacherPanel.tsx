import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Code2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  PenLine,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { SCHOOL_CONFIG, STORAGE_KEYS } from '../config';
import { analyzeTestItems, generateBlueprintSummary } from '../services/analysisService';
import {
  downloadBlueprintPdf,
  downloadQuestionPaperPdf,
  downloadRecapPdf,
  downloadStudentResultPdf,
  exportItemAnalysisExcel,
  exportRecapExcel,
} from '../services/exportService';
import {
  clearAllResults,
  deleteStudentResult,
  fetchAllResults,
  formatCorrectAnswerDisplay,
  getEffectiveGasUrl,
  saveGasUrl,
} from '../services/storageService';
import type { ExamResult, Question, TeacherTab } from '../types';
import { GasGuideModal } from './GasGuideModal';
import { QuestionEditorModal } from './QuestionEditorModal';

interface TeacherPanelProps {
  questions: Question[];
  onUpdateQuestion: (updated: Question) => void;
  onResetDefaultQuestions: () => void;
  allowReview: boolean;
  onToggleAllowReview: (next: boolean) => void;
  strictSecurityMode: boolean;
  onToggleStrictSecurityMode: (next: boolean) => void;
}

type SortField = 'timestamp' | 'nama' | 'noAbsen' | 'nilai';

export function TeacherPanel({
  questions,
  onUpdateQuestion,
  onResetDefaultQuestions,
  allowReview,
  onToggleAllowReview,
  strictSecurityMode,
  onToggleStrictSecurityMode,
}: TeacherPanelProps) {
  const [activeTab, setActiveTab] = useState<TeacherTab>('rekap');
  const [results, setResults] = useState<ExamResult[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [dataSourceWarning, setDataSourceWarning] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'info'; message: string } | null>(
    null,
  );

  const [liveSync, setLiveSync] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LIVE_SYNC);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [lastSyncedTime, setLastSyncedTime] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMapel, setFilterMapel] = useState('Semua');
  const [filterStatus, setFilterStatus] = useState('Semua');
  const [sortField, setSortField] = useState<SortField>('timestamp');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [selectedResult, setSelectedResult] = useState<ExamResult | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamResult | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [showClearModal, setShowClearModal] = useState(false);
  const [clearConfirmInput, setClearConfirmInput] = useState('');
  const [isClearing, setIsClearing] = useState(false);

  const [blueprintSearch, setBlueprintSearch] = useState('');
  const [blueprintElemen, setBlueprintElemen] = useState('Semua');
  const [blueprintLevel, setBlueprintLevel] = useState('Semua');

  const [bankSearch, setBankSearch] = useState('');
  const [bankElemen, setBankElemen] = useState('Semua');
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [showResetQuestionsConfirm, setShowResetQuestionsConfirm] = useState(false);
  const [isExportingNaskah, setIsExportingNaskah] = useState(false);

  const [gasUrlInput, setGasUrlInput] = useState(() => getEffectiveGasUrl());
  const [showGasGuide, setShowGasGuide] = useState(false);

  const showNotice = useCallback((type: 'success' | 'info', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 4500);
  }, []);

  const loadData = useCallback(async (silent = false) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    try {
      const { results: loaded, source } = await fetchAllResults();
      setResults(loaded);
      setLastSyncedTime(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
      if (source === 'local') {
        setDataSourceWarning(
          'Menampilkan data penyimpanan lokal. Pastikan URL Google Apps Script aktif untuk sinkronisasi lintas perangkat.',
        );
      } else {
        setDataSourceWarning('');
      }
    } catch {
      setDataSourceWarning('Gagal menyinkronkan data dengan Google Spreadsheet.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    const onSubmitted = () => void loadData(true);
    window.addEventListener('sd2_exam_submitted', onSubmitted);

    let channel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(STORAGE_KEYS.SYNC_CHANNEL);
      channel.onmessage = () => void loadData(true);
    }

    const timer = liveSync
      ? window.setInterval(() => void loadData(true), 20000)
      : undefined;

    return () => {
      window.removeEventListener('sd2_exam_submitted', onSubmitted);
      if (channel) channel.close();
      if (timer) window.clearInterval(timer);
    };
  }, [liveSync, loadData]);

  const uniqueMapel = useMemo(() => {
    const set = new Set<string>();
    results.forEach((r) => set.add(r.mataPelajaran || SCHOOL_CONFIG.MATA_PELAJARAN));
    return Array.from(set);
  }, [results]);

  const kpis = useMemo(() => {
    const total = results.length;
    const passed = results.filter(
      (r) => r.status === 'Lulus' || r.nilai >= SCHOOL_CONFIG.KKTP,
    ).length;
    const remedial = total - passed;
    const avg =
      total > 0
        ? (results.reduce((s, r) => s + (r.nilai || 0), 0) / total).toFixed(1)
        : '0';
    return { total, passed, remedial, avg };
  }, [results]);

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = results.filter((r) => {
      const mapel = r.mataPelajaran || SCHOOL_CONFIG.MATA_PELAJARAN;
      const isPassed = r.status === 'Lulus' || r.nilai >= SCHOOL_CONFIG.KKTP;
      const statusStr = isPassed ? 'Lulus' : 'Belum Lulus';

      if (filterMapel !== 'Semua' && mapel !== filterMapel) return false;
      if (filterStatus !== 'Semua' && statusStr !== filterStatus) return false;
      if (q) {
        return (
          r.nama.toLowerCase().includes(q) ||
          String(r.noAbsen).toLowerCase().includes(q)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'nilai') cmp = (a.nilai || 0) - (b.nilai || 0);
      else if (sortField === 'noAbsen') {
        cmp = (Number(a.noAbsen) || 0) - (Number(b.noAbsen) || 0);
      } else if (sortField === 'nama') {
        cmp = a.nama.localeCompare(b.nama);
      } else {
        cmp = (a.timestamp || '').localeCompare(b.timestamp || '');
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [results, searchQuery, filterMapel, filterStatus, sortField, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredResults.length / pageSize));
  const paginatedResults = filteredResults.slice(
    (page - 1) * pageSize,
    page * pageSize,
  );

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'nama' || field === 'noAbsen');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteStudentResult(
        deleteTarget.timestamp,
        deleteTarget.nama,
        deleteTarget.mataPelajaran,
      );
      setResults((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      showNotice('success', `Data siswa ${deleteTarget.nama} berhasil dihapus.`);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmClearAll = async () => {
    if (clearConfirmInput.trim().toUpperCase() !== 'HAPUS') return;
    setIsClearing(true);
    try {
      const targetMapel =
        filterMapel === 'Semua' ? SCHOOL_CONFIG.MATA_PELAJARAN : filterMapel;
      const resp = await clearAllResults(targetMapel, filterMapel === 'Semua');
      setShowClearModal(false);
      setClearConfirmInput('');
      showNotice('info', resp.message);
      await loadData(true);
    } finally {
      setIsClearing(false);
    }
  };

  const blueprintSummary = useMemo(
    () => generateBlueprintSummary(questions),
    [questions],
  );
  const itemAnalysis = useMemo(
    () => analyzeTestItems(questions, results),
    [questions, results],
  );

  const uniqueElements = useMemo(
    () => Array.from(new Set(questions.map((q) => q.elemen))),
    [questions],
  );

  const filteredBlueprints = useMemo(() => {
    const q = blueprintSearch.trim().toLowerCase();
    return blueprintSummary.blueprints.filter((row) => {
      if (blueprintElemen !== 'Semua' && row.elemen !== blueprintElemen) return false;
      if (blueprintLevel !== 'Semua' && row.levelKognitif !== blueprintLevel) return false;
      if (q) {
        return (
          row.materiPokok.toLowerCase().includes(q) ||
          row.indikatorSoal.toLowerCase().includes(q) ||
          row.tujuanPembelajaran.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [blueprintSummary, blueprintSearch, blueprintElemen, blueprintLevel]);

  const filteredBankQuestions = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    return questions.filter((item) => {
      if (bankElemen !== 'Semua' && item.elemen !== bankElemen) return false;
      if (q) {
        return (
          item.text.toLowerCase().includes(q) ||
          item.topic.toLowerCase().includes(q) ||
          String(item.id).includes(q)
        );
      }
      return true;
    });
  }, [questions, bankSearch, bankElemen]);

  const handleExportNaskah = async () => {
    setIsExportingNaskah(true);
    try {
      await downloadQuestionPaperPdf(questions);
      showNotice('success', 'Naskah soal PDF berhasil diunduh.');
    } finally {
      setIsExportingNaskah(false);
    }
  };

  const handleSaveGasUrl = (e: FormEvent) => {
    e.preventDefault();
    saveGasUrl(gasUrlInput);
    showNotice('success', 'URL Google Apps Script berhasil diperbarui.');
    void loadData(true);
  };

  const tabs: Array<{ id: TeacherTab; label: string; icon: ReactNode }> = [
    { id: 'rekap', label: 'Rekap Nilai', icon: <Users className="w-4 h-4" /> },
    { id: 'kisikisi', label: 'Kisi-Kisi Soal', icon: <FileText className="w-4 h-4" /> },
    { id: 'banksoal', label: 'Bank Soal & Cetak', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'analisis', label: 'Analisis Butir', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'pengaturan', label: 'Pengaturan', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Panel Guru &amp; Manajemen Asesmen
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {SCHOOL_CONFIG.SEKOLAH} · {SCHOOL_CONFIG.MATA_PELAJARAN} · Kelas{' '}
            {SCHOOL_CONFIG.KELAS}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              const next = !liveSync;
              setLiveSync(next);
              try {
                localStorage.setItem(STORAGE_KEYS.LIVE_SYNC, String(next));
              } catch {
                // Ignore storage failure
              }
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
              liveSync
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
            }`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {liveSync
                ? `Live Auto-Sync${lastSyncedTime ? ` · ${lastSyncedTime}` : ''}`
                : 'Auto-Sync Dijeda'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void loadData(false)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap min-h-[40px]"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span className="font-semibold">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup pemberitahuan"
            className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-200/70 rounded-xl overflow-x-auto">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                isActive
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'rekap' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 block">
                Total Peserta
              </span>
              <span className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1 block">
                {kpis.total} Siswa
              </span>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 block">
                Tuntas (KKTP {SCHOOL_CONFIG.KKTP})
              </span>
              <span className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1 block">
                {kpis.passed} Siswa
              </span>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 block">
                Perlu Remedial
              </span>
              <span className="text-2xl font-extrabold text-amber-700 tabular-nums mt-1 block">
                {kpis.remedial} Siswa
              </span>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 block">
                Rata-Rata Nilai
              </span>
              <span className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1 block">
                {kpis.avg}
              </span>
            </div>
          </div>

          {dataSourceWarning && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-3">
              <span>{dataSourceWarning}</span>
              <button
                type="button"
                onClick={() => setActiveTab('pengaturan')}
                className="px-3 py-1.5 bg-amber-200 hover:bg-amber-300 text-amber-950 font-bold rounded-lg whitespace-nowrap cursor-pointer"
              >
                Atur URL
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Cari nama atau no absen..."
                    className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none min-h-[40px]"
                  />
                </div>

                <select
                  aria-label="Filter mata pelajaran"
                  value={filterMapel}
                  onChange={(e) => {
                    setFilterMapel(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none min-h-[40px]"
                >
                  <option value="Semua">Semua Mapel</option>
                  {uniqueMapel.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter status kelulusan"
                  value={filterStatus}
                  onChange={(e) => {
                    setFilterStatus(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none min-h-[40px]"
                >
                  <option value="Semua">Semua Status</option>
                  <option value="Lulus">Lulus</option>
                  <option value="Belum Lulus">Belum Lulus</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadRecapPdf(filteredResults.length > 0 ? filteredResults : results)
                  }
                  disabled={results.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl disabled:opacity-45 cursor-pointer whitespace-nowrap min-h-[40px]"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Unduh Rekap PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => exportRecapExcel(results, questions)}
                  disabled={results.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl disabled:opacity-45 cursor-pointer whitespace-nowrap min-h-[40px]"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Unduh Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowClearModal(true)}
                  disabled={results.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl disabled:opacity-45 cursor-pointer whitespace-nowrap min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Hapus Semua</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3 text-center w-12">No</th>
                    <th
                      className="py-3 px-3 cursor-pointer hover:bg-slate-100"
                      onClick={() => toggleSort('timestamp')}
                    >
                      Timestamp
                    </th>
                    <th
                      className="py-3 px-3 cursor-pointer hover:bg-slate-100"
                      onClick={() => toggleSort('nama')}
                    >
                      Nama Siswa
                    </th>
                    <th className="py-3 px-3">Mata Pelajaran</th>
                    <th
                      className="py-3 px-3 text-center cursor-pointer hover:bg-slate-100"
                      onClick={() => toggleSort('noAbsen')}
                    >
                      Absen
                    </th>
                    <th className="py-3 px-3 text-center text-emerald-700">Benar</th>
                    <th className="py-3 px-3 text-center text-rose-700">Salah</th>
                    <th
                      className="py-3 px-3 text-center cursor-pointer hover:bg-slate-100"
                      onClick={() => toggleSort('nilai')}
                    >
                      Nilai
                    </th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-3 text-center">Integritas</th>
                    <th className="py-3 px-3 text-center w-28">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {isLoading ? (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-slate-500">
                        Memuat data hasil tes...
                      </td>
                    </tr>
                  ) : paginatedResults.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-slate-500">
                        {results.length === 0
                          ? 'Belum ada data nilai peserta didik yang tersimpan.'
                          : 'Tidak ada data yang cocok dengan filter pencarian.'}
                      </td>
                    </tr>
                  ) : (
                    paginatedResults.map((item, idx) => {
                      const isPassed =
                        item.status === 'Lulus' || item.nilai >= SCHOOL_CONFIG.KKTP;
                      return (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-500">
                            {(page - 1) * pageSize + idx + 1}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                            {item.timestamp}
                          </td>
                          <td className="py-3 px-3 font-semibold text-slate-900">
                            {item.nama}
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {item.mataPelajaran || SCHOOL_CONFIG.MATA_PELAJARAN}
                          </td>
                          <td className="py-3 px-3 text-center font-mono tabular-nums">
                            {item.noAbsen}
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-emerald-700 tabular-nums">
                            {item.benar}
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-rose-700 tabular-nums">
                            {item.salah}
                          </td>
                          <td
                            className={`py-3 px-3 text-center font-extrabold tabular-nums ${
                              isPassed ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {item.nilai}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            {isPassed ? (
                              <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Lulus
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                                Remedial
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            {item.submissionReason === 'violation_limit' ? (
                              <span className="inline-flex items-center gap-1 font-bold text-red-700">
                                <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                                Auto-Submit (3x)
                              </span>
                            ) : (item.violationsCount ?? 0) > 0 ? (
                              <span className="text-amber-700 font-semibold tabular-nums">
                                {item.violationsCount}x Peringatan
                              </span>
                            ) : (
                              <span className="text-slate-500">Bersih</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedResult(item)}
                                title="Lihat detail hasil"
                                className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                title="Hapus data siswa"
                                className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                <span className="tabular-nums">
                  Halaman {page} dari {totalPages} ({filteredResults.length} data)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={page === totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'kisikisi' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Matriks Kisi-Kisi Penulisan Soal
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Pemetaan Capaian Pembelajaran, Tujuan Pembelajaran, Indikator Soal, dan
                Level Kognitif ({questions.length} butir).
              </p>
            </div>
            <button
              type="button"
              onClick={() => downloadBlueprintPdf(questions)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap min-h-[42px]"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Unduh PDF Kisi-Kisi Resmi</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-700">Distribusi Elemen / CP</h3>
              <div className="space-y-2.5">
                {blueprintSummary.elemenDistribution.map((el) => (
                  <div key={el.elemen} className="text-xs">
                    <div className="flex justify-between text-slate-700 mb-1">
                      <span className="truncate pr-2">{el.elemen}</span>
                      <span className="font-bold tabular-nums">
                        {el.count} ({el.percentage}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600"
                        style={{ width: `${el.percentage}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-700">
                Distribusi Level Kognitif
              </h3>
              <div className="space-y-2.5">
                {blueprintSummary.levelDistribution.map((lv) => (
                  <div key={lv.level} className="text-xs">
                    <div className="flex justify-between text-slate-700 mb-1">
                      <span>{lv.label}</span>
                      <span className="font-bold tabular-nums">
                        {lv.count} ({lv.percentage}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600"
                        style={{ width: `${lv.percentage}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-700">Tingkat Kesukaran</h3>
              <div className="space-y-2.5">
                {blueprintSummary.difficultyDistribution.map((df) => (
                  <div key={df.difficulty} className="text-xs">
                    <div className="flex justify-between text-slate-700 mb-1">
                      <span>{df.difficulty}</span>
                      <span className="font-bold tabular-nums">
                        {df.count} ({df.percentage}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-700"
                        style={{ width: `${df.percentage}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={blueprintSearch}
                onChange={(e) => setBlueprintSearch(e.target.value)}
                placeholder="Cari materi atau indikator..."
                className="flex-1 min-w-[200px] max-w-xs px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none min-h-[40px]"
              />

              <select
                aria-label="Filter elemen kisi-kisi"
                value={blueprintElemen}
                onChange={(e) => setBlueprintElemen(e.target.value)}
                className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white min-h-[40px]"
              >
                <option value="Semua">Semua Elemen</option>
                {uniqueElements.map((el) => (
                  <option key={el} value={el}>
                    {el}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter level kognitif"
                value={blueprintLevel}
                onChange={(e) => setBlueprintLevel(e.target.value)}
                className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white min-h-[40px]"
              >
                <option value="Semua">Semua Level</option>
                <option value="L1">L1</option>
                <option value="L2">L2</option>
                <option value="L3">L3</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3 text-center w-12">No</th>
                    <th className="py-3 px-3 w-40">Elemen / CP</th>
                    <th className="py-3 px-3">Tujuan Pembelajaran</th>
                    <th className="py-3 px-3 w-44">Materi Pokok</th>
                    <th className="py-3 px-3">Indikator Soal</th>
                    <th className="py-3 px-3 text-center w-16">Level</th>
                    <th className="py-3 px-3 text-center w-24">Kesukaran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredBlueprints.map((row) => (
                    <tr key={row.questionId} className="hover:bg-slate-50">
                      <td className="py-3 px-3 text-center font-mono font-bold tabular-nums">
                        {row.noSoal}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900">{row.elemen}</td>
                      <td className="py-3 px-3 text-slate-600 leading-relaxed">
                        {row.tujuanPembelajaran}
                      </td>
                      <td className="py-3 px-3 text-slate-800 font-medium">
                        {row.materiPokok}
                      </td>
                      <td className="py-3 px-3 text-slate-600 leading-relaxed">
                        {row.indikatorSoal}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold">
                        {row.levelKognitif}
                      </td>
                      <td className="py-3 px-3 text-center">{row.difficulty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'banksoal' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Bank Soal &amp; Naskah Cetak
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Kelola butir soal aktif, sunting redaksi atau kunci jawaban, dan unduh
                naskah siap cetak.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleExportNaskah()}
                disabled={isExportingNaskah}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl cursor-pointer disabled:opacity-50 min-h-[42px]"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isExportingNaskah ? 'Menyiapkan PDF...' : 'Unduh Naskah Soal (PDF)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowResetQuestionsConfirm(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer min-h-[42px]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Reset Soal Default</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={bankSearch}
                onChange={(e) => setBankSearch(e.target.value)}
                placeholder="Cari nomor, topik, atau teks soal..."
                className="flex-1 min-w-[200px] max-w-sm px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none min-h-[40px]"
              />
              <select
                aria-label="Filter elemen bank soal"
                value={bankElemen}
                onChange={(e) => setBankElemen(e.target.value)}
                className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white min-h-[40px]"
              >
                <option value="Semua">Semua Elemen</option>
                {uniqueElements.map((el) => (
                  <option key={el} value={el}>
                    {el}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-slate-200">
              {filteredBankQuestions.map((q) => (
                <div
                  key={q.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-bold text-slate-900 tabular-nums">
                        Soal #{q.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{q.elemen}</span>
                      <span aria-hidden="true">·</span>
                      <span>{q.topic}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {q.levelKognitif} / {q.difficulty}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed">{q.text}</p>
                    <p className="text-xs text-emerald-700 font-semibold">
                      Kunci: {formatCorrectAnswerDisplay(q)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingQuestion(q)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl shrink-0 cursor-pointer self-start"
                  >
                    <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Edit Soal</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'analisis' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Analisis Butir Soal (Teori Tes Klasik)
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Menghitung Indeks Kesukaran Empiris (P) dan Daya Pembeda (D) berdasarkan
                data respons peserta didik.
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportItemAnalysisExcel(results, questions)}
              disabled={results.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl cursor-pointer disabled:opacity-45 min-h-[42px]"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              <span>Unduh Matriks Analisis (.xlsx)</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3 text-center w-12">No</th>
                    <th className="py-3 px-3">Elemen &amp; Materi</th>
                    <th className="py-3 px-3 text-center">Kunci</th>
                    <th className="py-3 px-3 text-center">Benar</th>
                    <th className="py-3 px-3 text-center">Salah</th>
                    <th className="py-3 px-3 text-center">Ketercapaian</th>
                    <th className="py-3 px-3 text-center">Kesukaran (P)</th>
                    <th className="py-3 px-3 text-center">Daya Pembeda (D)</th>
                    <th className="py-3 px-3">Rekomendasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {itemAnalysis.map((row) => (
                    <tr key={row.questionId} className="hover:bg-slate-50">
                      <td className="py-3 px-3 text-center font-mono font-bold tabular-nums">
                        {row.questionNumber}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-900 block">
                          {row.topic}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {row.elemen} · {row.levelKognitif}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold">
                        {row.correctAnswerDisplay}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-emerald-700 tabular-nums">
                        {row.correctCount}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-rose-700 tabular-nums">
                        {row.incorrectCount}
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums">
                        {row.persentaseKetercapaian}%
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums">
                        <span className="font-mono font-bold">{row.indeksKesukaran}</span>
                        <span className="text-[11px] text-slate-500 block">
                          {row.klasifikasiKesukaran}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums">
                        <span className="font-mono font-bold">{row.dayaPembeda}</span>
                        <span className="text-[11px] text-slate-500 block">
                          {row.interpretasiDayaPembeda}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600">{row.rekomendasi}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'pengaturan' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Pengaturan Pelaksanaan Ujian
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Atur keamanan ujian dan akses pembahasan setelah siswa selesai mengerjakan.
              </p>
            </div>

            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Izinkan Siswa Melihat Pembahasan &amp; Kunci
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Jika diaktifkan, halaman laporan hasil tes siswa menampilkan kunci
                    jawaban dan pembahasan lengkap.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allowReview}
                  onClick={() => onToggleAllowReview(!allowReview)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    allowReview ? 'bg-emerald-700' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                      allowReview ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-start justify-between gap-4 pt-4 border-t border-slate-100">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Mode Pengawasan Ketat (Anti-Pindah Tab)
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Mengaktifkan layar penuh dan memantau perpindahan tab browser dengan
                    batas 3 kali pelanggaran sebelum auto-submit.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={strictSecurityMode}
                  onClick={() => onToggleStrictSecurityMode(!strictSecurityMode)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    strictSecurityMode ? 'bg-emerald-700' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                      strictSecurityMode ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Sinkronisasi Google Spreadsheet
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Hubungkan aplikasi dengan URL Web App Google Apps Script sekolah.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGasGuide(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Panduan &amp; Skrip GAS</span>
              </button>
            </div>

            <form
              onSubmit={handleSaveGasUrl}
              className="space-y-4 pt-2 border-t border-slate-100"
            >
              <div>
                <label
                  htmlFor="input-gas-url"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  URL Google Apps Script Web App (/exec)
                </label>
                <input
                  id="input-gas-url"
                  type="url"
                  value={gasUrlInput}
                  onChange={(e) => setGasUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setGasUrlInput(SCHOOL_CONFIG.GOOGLE_APPS_SCRIPT_URL);
                    saveGasUrl('');
                    showNotice(
                      'info',
                      'URL Spreadsheet dikembalikan ke konfigurasi bawaan sekolah.',
                    );
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Gunakan URL Bawaan Sekolah
                </button>

                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl cursor-pointer"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Simpan URL</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-slate-200 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                Detail Hasil Peserta Didik
              </h3>
              <button
                type="button"
                onClick={() => setSelectedResult(null)}
                aria-label="Tutup detail hasil"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Nama Siswa</span>
                <span className="font-bold text-slate-900">{selectedResult.nama}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Nomor Absen / Kelas</span>
                <span className="font-medium text-slate-800 tabular-nums">
                  {selectedResult.noAbsen} / Kelas {selectedResult.kelas}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Tanggal Lahir</span>
                <span className="font-medium text-slate-800">
                  {selectedResult.tglLahir || '-'}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Waktu Pengerjaan</span>
                <span className="font-medium text-slate-800 tabular-nums">
                  {selectedResult.timestamp}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Benar / Salah / Nilai</span>
                <span className="font-bold text-emerald-700 tabular-nums">
                  {selectedResult.benar} Benar · {selectedResult.salah} Salah · Nilai{' '}
                  {selectedResult.nilai}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => downloadStudentResultPdf(selectedResult)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Lembar Hasil (PDF)</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedResult(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-xl space-y-4">
            <h4 className="text-base font-bold text-slate-900">
              Hapus Data Nilai Siswa?
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Data atas nama <strong>{deleteTarget.nama}</strong> (Absen{' '}
              {deleteTarget.noAbsen}) akan dihapus dari daftar lokal dan Google
              Spreadsheet.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showClearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-xl space-y-4">
            <h4 className="text-base font-bold text-slate-900">
              Konfirmasi Hapus Semua Data
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Tindakan ini akan menghapus seluruh rekapan nilai siswa pada filter aktif (
              {filterMapel}). Ketik <strong className="text-red-600">HAPUS</strong> untuk
              melanjutkan.
            </p>
            <input
              type="text"
              value={clearConfirmInput}
              onChange={(e) => setClearConfirmInput(e.target.value)}
              placeholder="Ketik HAPUS..."
              className="w-full px-3 py-2 text-xs sm:text-sm font-bold uppercase rounded-xl border border-slate-300 focus:ring-2 focus:ring-red-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isClearing}
                onClick={() => {
                  setShowClearModal(false);
                  setClearConfirmInput('');
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  isClearing || clearConfirmInput.trim().toUpperCase() !== 'HAPUS'
                }
                onClick={() => void handleConfirmClearAll()}
                className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl cursor-pointer disabled:opacity-40"
              >
                {isClearing ? 'Menghapus...' : `Hapus Semua (${results.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {showResetQuestionsConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-xl space-y-4">
            <h4 className="text-base font-bold text-slate-900">
              Kembalikan Soal ke Pengaturan Awal?
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Seluruh perubahan yang pernah Anda lakukan pada Bank Soal akan dikembalikan
              ke 50 soal standar bawaan.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowResetQuestionsConfirm(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetDefaultQuestions();
                  setShowResetQuestionsConfirm(false);
                  showNotice('success', 'Bank soal berhasil dikembalikan ke default.');
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Ya, Reset Soal
              </button>
            </div>
          </div>
        </div>
      )}

      <QuestionEditorModal
        question={editingQuestion}
        isOpen={Boolean(editingQuestion)}
        onClose={() => setEditingQuestion(null)}
        onSave={(updated) => {
          onUpdateQuestion(updated);
          showNotice('success', `Soal #${updated.id} berhasil diperbarui.`);
        }}
      />

      <GasGuideModal isOpen={showGasGuide} onClose={() => setShowGasGuide(false)} />
    </section>
  );
}
