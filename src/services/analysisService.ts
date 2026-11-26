import type {
  BlueprintRow,
  BlueprintSummary,
  CognitiveLevel,
  DifficultyLevel,
  ExamResult,
  ItemAnalysisRow,
  Question,
  QuestionType,
} from '../types';
import { formatCorrectAnswerDisplay, getQuestionTypeLabel } from './storageService';

export function generateBlueprintSummary(questions: Question[]): BlueprintSummary {
  const total = Math.max(1, questions.length);

  const blueprints: BlueprintRow[] = questions.map((q, index) => ({
    noSoal: index + 1,
    questionId: q.id,
    elemen: q.elemen,
    tujuanPembelajaran: q.tujuanPembelajaran,
    materiPokok: q.topic,
    indikatorSoal: q.indikatorSoal,
    levelKognitif: q.levelKognitif,
    difficulty: q.difficulty,
    bentukSoal: getQuestionTypeLabel(q.type),
    bobot: q.bobot || 1,
  }));

  const elemenMap = new Map<string, number>();
  questions.forEach((q) => {
    elemenMap.set(q.elemen, (elemenMap.get(q.elemen) || 0) + 1);
  });

  const elemenDistribution = Array.from(elemenMap.entries()).map(([elemen, count]) => ({
    elemen,
    count,
    percentage: Math.round((count / total) * 100),
  }));

  const levels: Array<{ level: CognitiveLevel; label: string }> = [
    { level: 'L1', label: 'L1 · LOTS (Pengetahuan & Pemahaman)' },
    { level: 'L2', label: 'L2 · MOTS (Penerapan & Ilustrasi)' },
    { level: 'L3', label: 'L3 · HOTS (Analisis & Pemecahan Masalah)' },
  ];

  const levelDistribution = levels.map((item) => {
    const count = questions.filter((q) => q.levelKognitif === item.level).length;
    return {
      level: item.level,
      label: item.label,
      count,
      percentage: Math.round((count / total) * 100),
    };
  });

  const difficulties: DifficultyLevel[] = ['Mudah', 'Sedang', 'Sukar'];
  const difficultyDistribution = difficulties.map((difficulty) => {
    const count = questions.filter((q) => q.difficulty === difficulty).length;
    return {
      difficulty,
      count,
      percentage: Math.round((count / total) * 100),
    };
  });

  const types: Array<{ type: QuestionType; label: string }> = [
    { type: 'pg', label: 'Pilihan Ganda (PG)' },
    { type: 'pgk', label: 'PG Kompleks (PGK)' },
    { type: 'pgk_kategori', label: 'PGK Kategori (B/S)' },
  ];

  const typeDistribution = types
    .map((item) => {
      const count = questions.filter((q) => q.type === item.type).length;
      return {
        type: item.type,
        label: item.label,
        count,
        percentage: Math.round((count / total) * 100),
      };
    })
    .filter((entry) => entry.count > 0);

  return {
    blueprints,
    elemenDistribution,
    levelDistribution,
    difficultyDistribution,
    typeDistribution,
  };
}

export function analyzeTestItems(
  questions: Question[],
  results: ExamResult[],
): ItemAnalysisRow[] {
  const validResults = results.filter(
    (r) => r.itemResponses && Object.keys(r.itemResponses).length > 0,
  );
  const sorted = [...validResults].sort((a, b) => (b.nilai || 0) - (a.nilai || 0));
  const groupSize = Math.max(1, Math.round(sorted.length * 0.27));
  const upperGroup = sorted.slice(0, groupSize);
  const lowerGroup = sorted.slice(-groupSize);

  return questions.map((q, index) => {
    let correctCount = 0;
    let partialCount = 0;
    let incorrectCount = 0;
    let totalScore = 0;
    let totalAttempts = 0;

    validResults.forEach((res) => {
      const resp = res.itemResponses?.[q.id];
      if (!resp) return;
      totalAttempts += 1;
      totalScore += Number(resp.score || 0);
      if (resp.status === 'benar' || resp.isCorrect) {
        correctCount += 1;
      } else if (resp.status === 'sebagian') {
        partialCount += 1;
      } else {
        incorrectCount += 1;
      }
    });

    const indeksKesukaran =
      totalAttempts > 0 ? Math.round((totalScore / totalAttempts) * 100) / 100 : 0;
    const persentaseKetercapaian =
      totalAttempts > 0 ? Math.round((totalScore / totalAttempts) * 100) : 0;

    let klasifikasiKesukaran = 'Belum Ada Data';
    if (totalAttempts > 0) {
      klasifikasiKesukaran =
        indeksKesukaran >= 0.71 ? 'Mudah' : indeksKesukaran >= 0.31 ? 'Sedang' : 'Sukar';
    }

    let dayaPembeda = 0;
    if (validResults.length >= 2) {
      const upperAvg =
        upperGroup.reduce(
          (sum, res) => sum + Number(res.itemResponses?.[q.id]?.score || 0),
          0,
        ) / upperGroup.length;
      const lowerAvg =
        lowerGroup.reduce(
          (sum, res) => sum + Number(res.itemResponses?.[q.id]?.score || 0),
          0,
        ) / lowerGroup.length;
      dayaPembeda = Math.round((upperAvg - lowerAvg) * 100) / 100;
    }

    let interpretasiDayaPembeda = 'Belum Ada Data';
    let rekomendasi = 'Menunggu minimal 2 data pengerjaan lengkap';

    if (validResults.length >= 2) {
      if (dayaPembeda >= 0.4) {
        interpretasiDayaPembeda = 'Sangat Baik';
        rekomendasi = 'Pertahankan dalam bank soal';
      } else if (dayaPembeda >= 0.3) {
        interpretasiDayaPembeda = 'Baik';
        rekomendasi = 'Layak digunakan kembali';
      } else if (dayaPembeda >= 0.2) {
        interpretasiDayaPembeda = 'Cukup';
        rekomendasi = 'Pertimbangkan revisi pengecoh';
      } else if (dayaPembeda >= 0) {
        interpretasiDayaPembeda = 'Jelek';
        rekomendasi = 'Perlu revisi redaksi/pengecoh';
      } else {
        interpretasiDayaPembeda = 'Negatif (Ditolak)';
        rekomendasi = 'Ganti atau perbaiki kunci soal';
      }
    }

    return {
      questionId: q.id,
      questionNumber: index + 1,
      elemen: q.elemen,
      topic: q.topic,
      type: q.type,
      levelKognitif: q.levelKognitif,
      difficulty: q.difficulty,
      correctAnswerDisplay: formatCorrectAnswerDisplay(q),
      totalAttempts,
      correctCount,
      partialCount,
      incorrectCount,
      persentaseKetercapaian,
      indeksKesukaran,
      klasifikasiKesukaran,
      dayaPembeda,
      interpretasiDayaPembeda,
      rekomendasi,
    };
  });
}
