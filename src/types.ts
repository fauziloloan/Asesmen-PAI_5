export type QuestionType = 'pg' | 'pgk' | 'pgk_kategori';
export type CognitiveLevel = 'L1' | 'L2' | 'L3';
export type DifficultyLevel = 'Mudah' | 'Sedang' | 'Sukar';
export type ExamStage = 1 | 2 | 3 | 4;
export type TeacherTab = 'rekap' | 'kisikisi' | 'banksoal' | 'analisis' | 'pengaturan';

export interface QuestionOption {
  id: string;
  text: string;
}

export interface StatementItem {
  id: string;
  text: string;
  correctAnswer: boolean;
}

export interface Question {
  id: number;
  originalQuestionId?: number;
  type: QuestionType;
  elemen: string;
  topic: string;
  levelKognitif: CognitiveLevel;
  difficulty: DifficultyLevel;
  bobot?: number;
  tujuanPembelajaran: string;
  indikatorSoal: string;
  text: string;
  imageUrl?: string;
  imageCaption?: string;
  options?: QuestionOption[];
  statements?: StatementItem[];
  correctAnswer?: string | string[];
  explanation: string;
}

export interface StudentBirthDate {
  hari: string;
  bulan: string;
  tahun: string;
}

export interface StudentIdentity {
  nama: string;
  noAbsen: string;
  tglLahir: StudentBirthDate;
}

export interface ItemResponse {
  questionId: number;
  isCorrect: boolean;
  score: number;
  maxScore: number;
  status: 'benar' | 'sebagian' | 'salah';
  userAnswerText: string;
}

export interface ViolationLog {
  timestamp: string;
  reason: string;
}

export interface ExamResult {
  id: string;
  timestamp: string;
  nama: string;
  kelas: string;
  noAbsen: string;
  tglLahir: string;
  benar: number;
  salah: number;
  nilai: number;
  status: string;
  mataPelajaran: string;
  sekolah: string;
  durasiPengerjaan?: string;
  violationsCount?: number;
  submissionReason?: 'manual' | 'time_up' | 'violation_limit';
  terminationNote?: string;
  violationLogs?: ViolationLog[];
  itemResponses?: Record<number, ItemResponse>;
  rawAnswers?: Record<string, unknown>;
}

export interface BlueprintRow {
  noSoal: number;
  questionId: number;
  elemen: string;
  tujuanPembelajaran: string;
  materiPokok: string;
  indikatorSoal: string;
  levelKognitif: CognitiveLevel;
  difficulty: DifficultyLevel;
  bentukSoal: string;
  bobot: number;
}

export interface BlueprintSummary {
  blueprints: BlueprintRow[];
  elemenDistribution: Array<{ elemen: string; count: number; percentage: number }>;
  levelDistribution: Array<{ level: CognitiveLevel; label: string; count: number; percentage: number }>;
  difficultyDistribution: Array<{ difficulty: DifficultyLevel; count: number; percentage: number }>;
  typeDistribution: Array<{ type: QuestionType; label: string; count: number; percentage: number }>;
}

export interface ItemAnalysisRow {
  questionId: number;
  questionNumber: number;
  elemen: string;
  topic: string;
  type: QuestionType;
  levelKognitif: CognitiveLevel;
  difficulty: DifficultyLevel;
  correctAnswerDisplay: string;
  totalAttempts: number;
  correctCount: number;
  partialCount: number;
  incorrectCount: number;
  persentaseKetercapaian: number;
  indeksKesukaran: number;
  klasifikasiKesukaran: string;
  dayaPembeda: number;
  interpretasiDayaPembeda: string;
  rekomendasi: string;
}
