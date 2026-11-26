import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  ImageOff,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SCHOOL_CONFIG } from '../config';
import { submitExamResult } from '../services/storageService';
import type {
  ExamResult,
  ItemResponse,
  Question,
  StudentIdentity,
  ViolationLog,
} from '../types';

interface ExamInterfaceProps {
  student: StudentIdentity;
  questions: Question[];
  strictSecurityMode: boolean;
  onFinishExam: (result: ExamResult) => void;
}

type AnswerValue = string | string[] | Record<string, boolean>;

function shuffleWithinDifficultyTiers(questions: Question[]): Question[] {
  const shuffleTier = (list: Question[]) => {
    const copy = list.map((q) => ({
      ...q,
      originalQuestionId: q.originalQuestionId ?? q.id,
    }));
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const mudah = shuffleTier(questions.filter((q) => q.difficulty === 'Mudah'));
  const sedang = shuffleTier(questions.filter((q) => q.difficulty === 'Sedang'));
  const sukar = shuffleTier(questions.filter((q) => q.difficulty === 'Sukar'));
  const others = shuffleTier(
    questions.filter(
      (q) =>
        q.difficulty !== 'Mudah' &&
        q.difficulty !== 'Sedang' &&
        q.difficulty !== 'Sukar',
    ),
  );

  return [...mudah, ...sedang, ...sukar, ...others];
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDurationReadable(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m} menit ${s} detik`;
}

export function ExamInterface({
  student,
  questions,
  strictSecurityMode,
  onFinishExam,
}: ExamInterfaceProps) {
  const orderedQuestions = useMemo(
    () => shuffleWithinDifficultyTiers(questions),
    [questions],
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, AnswerValue>>({});
  const [timeLeft, setTimeLeft] = useState<number>(SCHOOL_CONFIG.EXAM_DURATION_SECONDS);
  const [violations, setViolations] = useState(0);
  const [warningModalReason, setWarningModalReason] = useState<string | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autoSubmitMessage, setAutoSubmitMessage] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});

  const startTimeRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);
  const violationsCountRef = useRef(0);
  const violationLogsRef = useRef<ViolationLog[]>([]);
  const lastViolationAtRef = useRef(0);
  const answersRef = useRef<Record<number, AnswerValue>>({});
  answersRef.current = answers;

  const currentQuestion = orderedQuestions[currentIndex];
  const totalQuestions = orderedQuestions.length;

  const isQuestionAnswered = useCallback(
    (index: number, map: Record<number, AnswerValue> = answers): boolean => {
      const q = orderedQuestions[index];
      const val = map[index];
      if (!q || val === undefined) return false;
      if (q.type === 'pg') {
        return typeof val === 'string' && val.length > 0;
      }
      if (q.type === 'pgk') {
        return Array.isArray(val) && val.length > 0;
      }
      if (q.type === 'pgk_kategori' && typeof val === 'object' && !Array.isArray(val)) {
        return (q.statements || []).every((st) => val[st.id] !== undefined);
      }
      return false;
    },
    [orderedQuestions, answers],
  );

  const answeredCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < totalQuestions; i++) {
      if (isQuestionAnswered(i, answers)) count += 1;
    }
    return count;
  }, [answers, isQuestionAnswered, totalQuestions]);

  const progressPct = Math.round((answeredCount / Math.max(1, totalQuestions)) * 100);

  const buildResult = useCallback(
    (
      reason: 'manual' | 'time_up' | 'violation_limit',
      terminationNote?: string,
    ): ExamResult => {
      let totalPoints = 0;
      let exactCorrectCount = 0;
      const itemResponses: Record<number, ItemResponse> = {};
      const rawAnswers: Record<string, unknown> = {};
      const currentMap = answersRef.current;

      orderedQuestions.forEach((q, idx) => {
        const userVal = currentMap[idx];
        const sourceQ = questions.find((item) => item.id === q.originalQuestionId) || q;
        rawAnswers[String(sourceQ.id)] = userVal ?? null;

        if (q.type === 'pg') {
          const correctOpt = sourceQ.options?.find((o) => o.id === sourceQ.correctAnswer);
          const isCorrect = Boolean(correctOpt && userVal === correctOpt.text);
          if (isCorrect) {
            totalPoints += 1;
            exactCorrectCount += 1;
          }
          itemResponses[sourceQ.id] = {
            questionId: sourceQ.id,
            isCorrect,
            score: isCorrect ? 1 : 0,
            maxScore: 1,
            status: isCorrect ? 'benar' : 'salah',
            userAnswerText: typeof userVal === 'string' ? userVal : '-',
          };
        } else if (q.type === 'pgk') {
          const correctIds = Array.isArray(sourceQ.correctAnswer)
            ? sourceQ.correctAnswer
            : [];
          const correctTexts = (sourceQ.options || [])
            .filter((o) => correctIds.includes(o.id))
            .map((o) => o.text);
          const selectedTexts = Array.isArray(userVal) ? userVal : [];
          const allExact =
            correctTexts.length === selectedTexts.length &&
            correctTexts.every((t) => selectedTexts.includes(t));
          const partialMatches = selectedTexts.filter((t) =>
            correctTexts.includes(t),
          ).length;

          if (allExact && correctTexts.length > 0) {
            totalPoints += 1;
            exactCorrectCount += 1;
            itemResponses[sourceQ.id] = {
              questionId: sourceQ.id,
              isCorrect: true,
              score: 1,
              maxScore: 1,
              status: 'benar',
              userAnswerText: selectedTexts.join(', '),
            };
          } else if (partialMatches > 0) {
            const partialScore =
              Math.round((partialMatches / Math.max(1, correctTexts.length)) * 100) / 100;
            totalPoints += partialScore;
            itemResponses[sourceQ.id] = {
              questionId: sourceQ.id,
              isCorrect: false,
              score: partialScore,
              maxScore: 1,
              status: 'sebagian',
              userAnswerText: selectedTexts.join(', '),
            };
          } else {
            itemResponses[sourceQ.id] = {
              questionId: sourceQ.id,
              isCorrect: false,
              score: 0,
              maxScore: 1,
              status: 'salah',
              userAnswerText: selectedTexts.length > 0 ? selectedTexts.join(', ') : 'Kosong',
            };
          }
        } else if (q.type === 'pgk_kategori') {
          const statements = sourceQ.statements || [];
          const userObj =
            typeof userVal === 'object' && userVal && !Array.isArray(userVal)
              ? userVal
              : {};
          let matched = 0;
          statements.forEach((st) => {
            if (userObj[st.id] === st.correctAnswer) matched += 1;
          });

          if (matched === statements.length && statements.length > 0) {
            totalPoints += 1;
            exactCorrectCount += 1;
            itemResponses[sourceQ.id] = {
              questionId: sourceQ.id,
              isCorrect: true,
              score: 1,
              maxScore: 1,
              status: 'benar',
              userAnswerText: 'Semua Benar',
            };
          } else if (matched > 0) {
            const partialScore =
              Math.round((matched / Math.max(1, statements.length)) * 100) / 100;
            totalPoints += partialScore;
            itemResponses[sourceQ.id] = {
              questionId: sourceQ.id,
              isCorrect: false,
              score: partialScore,
              maxScore: 1,
              status: 'sebagian',
              userAnswerText: `${matched}/${statements.length} Pernyataan Benar`,
            };
          } else {
            itemResponses[sourceQ.id] = {
              questionId: sourceQ.id,
              isCorrect: false,
              score: 0,
              maxScore: 1,
              status: 'salah',
              userAnswerText: 'Salah Semua',
            };
          }
        }
      });

      const nilai = Math.round((totalPoints / Math.max(1, totalQuestions)) * 100);
      const salah = totalQuestions - exactCorrectCount;
      const status = nilai >= SCHOOL_CONFIG.KKTP ? 'Lulus' : 'Belum Lulus';
      const elapsedSeconds = Math.max(
        1,
        Math.round((Date.now() - startTimeRef.current) / 1000),
      );
      const tglLahirStr = student.tglLahir
        ? `${student.tglLahir.hari} ${student.tglLahir.bulan} ${student.tglLahir.tahun}`
        : '-';

      return {
        id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toLocaleString('id-ID', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        nama: student.nama,
        kelas: SCHOOL_CONFIG.KELAS,
        noAbsen: student.noAbsen,
        tglLahir: tglLahirStr,
        benar: exactCorrectCount,
        salah,
        nilai,
        status,
        mataPelajaran: SCHOOL_CONFIG.MATA_PELAJARAN,
        sekolah: SCHOOL_CONFIG.SEKOLAH,
        durasiPengerjaan: formatDurationReadable(elapsedSeconds),
        violationsCount: violationsCountRef.current,
        submissionReason: reason,
        terminationNote,
        violationLogs: [...violationLogsRef.current],
        itemResponses,
        rawAnswers,
      };
    },
    [orderedQuestions, questions, student, totalQuestions],
  );

  const finalizeExam = useCallback(
    async (
      reason: 'manual' | 'time_up' | 'violation_limit',
      terminationNote?: string,
    ) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setIsSubmitting(true);
      setShowSubmitConfirm(false);

      if (document.fullscreenElement && document.exitFullscreen) {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore exitFullscreen failure
        }
      }

      const result = buildResult(reason, terminationNote);
      await submitExamResult(result);
      onFinishExam(result);
    },
    [buildResult, onFinishExam],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void finalizeExam('time_up', 'Waktu pengerjaan ujian telah habis.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [finalizeExam]);

  useEffect(() => {
    if (!strictSecurityMode) return;

    const enterFullscreen = async () => {
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Fullscreen may be blocked by iframe sandbox or browser policy
      }
    };
    void enterFullscreen();

    const recordViolation = (reason: string) => {
      if (submittedRef.current) return;
      const now = Date.now();
      if (now - lastViolationAtRef.current < 1500) return;
      lastViolationAtRef.current = now;

      const nextCount = violationsCountRef.current + 1;
      violationsCountRef.current = nextCount;
      setViolations(nextCount);

      violationLogsRef.current.push({
        timestamp: new Date().toLocaleTimeString('id-ID'),
        reason,
      });

      if (nextCount >= SCHOOL_CONFIG.MAX_VIOLATIONS) {
        setAutoSubmitMessage(
          `Batas pelanggaran tercapai (${nextCount}/${SCHOOL_CONFIG.MAX_VIOLATIONS}). Jawaban dikumpulkan otomatis.`,
        );
        window.setTimeout(() => {
          void finalizeExam(
            'violation_limit',
            `Siswa terdeteksi ${reason} hingga mencapai batas ${SCHOOL_CONFIG.MAX_VIOLATIONS} kali pelanggaran.`,
          );
        }, 1200);
      } else {
        setWarningModalReason(reason);
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        recordViolation('Berpindah tab atau meminimalkan jendela ujian');
      }
    };

    const handleWindowBlur = () => {
      recordViolation('Keluar dari fokus jendela ujian');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [strictSecurityMode, finalizeExam]);

  const handleSelectPg = (text: string) => {
    setAnswers((prev) => ({ ...prev, [currentIndex]: text }));
  };

  const handleTogglePgk = (text: string) => {
    setAnswers((prev) => {
      const existing = Array.isArray(prev[currentIndex]) ? (prev[currentIndex] as string[]) : [];
      const next = existing.includes(text)
        ? existing.filter((item) => item !== text)
        : [...existing, text];
      return { ...prev, [currentIndex]: next };
    });
  };

  const handleSelectCategory = (statementId: string, val: boolean) => {
    setAnswers((prev) => {
      const existing =
        typeof prev[currentIndex] === 'object' &&
        prev[currentIndex] !== null &&
        !Array.isArray(prev[currentIndex])
          ? (prev[currentIndex] as Record<string, boolean>)
          : {};
      return {
        ...prev,
        [currentIndex]: { ...existing, [statementId]: val },
      };
    });
  };

  const isLowTime = timeLeft <= 300;
  const levelLabel =
    currentQuestion.levelKognitif === 'L1'
      ? 'LOTS'
      : currentQuestion.levelKognitif === 'L2'
        ? 'MOTS'
        : 'HOTS';
  const diffLabel =
    currentQuestion.difficulty === 'Sukar' ? 'Sulit' : currentQuestion.difficulty;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
            <span className="font-bold text-slate-800">{student.nama}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Absen {student.noAbsen}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {answeredCount}/{totalQuestions} Terjawab ({progressPct}%)
            </span>
          </div>
          <div className="w-48 sm:w-72 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {strictSecurityMode && violations > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold tabular-nums">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
              <span>
                Peringatan {violations}/{SCHOOL_CONFIG.MAX_VIOLATIONS}
              </span>
            </div>
          )}

          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-mono font-bold tabular-nums ${
              isLowTime
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          >
            <Clock className="w-4 h-4" aria-hidden="true" />
            <span>{formatTimer(timeLeft)}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
              <span className="font-bold text-emerald-700 tabular-nums">
                Soal {currentIndex + 1} dari {totalQuestions}
              </span>
              <span aria-hidden="true">·</span>
              <span>{currentQuestion.elemen}</span>
              <span aria-hidden="true">·</span>
              <span>{currentQuestion.topic}</span>
            </div>

            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {levelLabel} · {diffLabel}
            </span>
          </div>

          {currentQuestion.imageUrl && (
            <figure className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
              {brokenImages[currentQuestion.id] ? (
                <div className="w-full h-48 flex flex-col items-center justify-center gap-2 bg-slate-100 text-slate-500 px-4 text-center">
                  <ImageOff className="w-6 h-6" aria-hidden="true" />
                  <p className="text-xs font-medium">{currentQuestion.topic}</p>
                </div>
              ) : (
                <img
                  src={currentQuestion.imageUrl}
                  alt={currentQuestion.imageCaption || `Ilustrasi soal nomor ${currentIndex + 1}`}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setBrokenImages((prev) => ({ ...prev, [currentQuestion.id]: true }))
                  }
                  className="w-full max-h-80 object-cover"
                />
              )}
              {currentQuestion.imageCaption && (
                <figcaption className="px-4 py-2.5 text-xs text-slate-600 bg-slate-50 border-t border-slate-200">
                  {currentQuestion.imageCaption}
                </figcaption>
              )}
            </figure>
          )}

          <div className="text-base sm:text-lg text-slate-900 leading-relaxed font-medium">
            {currentQuestion.text}
          </div>

          {currentQuestion.type === 'pg' && currentQuestion.options && (
            <div className="space-y-3 pt-1" role="radiogroup" aria-label="Pilihan Jawaban">
              {currentQuestion.options.map((opt) => {
                const selected = answers[currentIndex] === opt.text;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectPg(opt.text)}
                    className={`w-full text-left p-4 rounded-xl border transition-all flex items-start gap-3.5 cursor-pointer min-h-[52px] focus-visible:outline-2 focus-visible:outline-emerald-700 ${
                      selected
                        ? 'bg-emerald-50 border-emerald-600 text-slate-900'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums ${
                        selected
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {opt.id}
                    </span>
                    <span className="text-sm sm:text-base leading-relaxed">{opt.text}</span>
                  </button>
                );
              })}
            </div>
          )}

          {currentQuestion.type === 'pgk' && currentQuestion.options && (
            <div className="space-y-3 pt-1">
              <p className="text-xs font-semibold text-emerald-700">
                Pilih lebih dari satu jawaban yang benar:
              </p>
              {currentQuestion.options.map((opt) => {
                const selectedList = Array.isArray(answers[currentIndex])
                  ? (answers[currentIndex] as string[])
                  : [];
                const selected = selectedList.includes(opt.text);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleTogglePgk(opt.text)}
                    className={`w-full text-left p-4 rounded-xl border transition-all flex items-start gap-3.5 cursor-pointer min-h-[52px] ${
                      selected
                        ? 'bg-emerald-50 border-emerald-600 text-slate-900'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                        selected
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {selected ? '✓' : opt.id}
                    </span>
                    <span className="text-sm sm:text-base leading-relaxed">{opt.text}</span>
                  </button>
                );
              })}
            </div>
          )}

          {currentQuestion.type === 'pgk_kategori' && currentQuestion.statements && (
            <div className="space-y-3 pt-1">
              <p className="text-xs font-semibold text-emerald-700">
                Tentukan Benar atau Salah untuk setiap pernyataan berikut:
              </p>
              {currentQuestion.statements.map((st, idx) => {
                const valMap =
                  typeof answers[currentIndex] === 'object' &&
                  answers[currentIndex] !== null &&
                  !Array.isArray(answers[currentIndex])
                    ? (answers[currentIndex] as Record<string, boolean>)
                    : {};
                const selectedVal = valMap[st.id];
                return (
                  <div
                    key={st.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <p className="text-sm text-slate-800 leading-relaxed">
                      <span className="font-semibold text-slate-900 mr-1.5">{idx + 1}.</span>
                      {st.text}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSelectCategory(st.id, true)}
                        className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer min-h-[40px] ${
                          selectedVal === true
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        Benar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory(st.id, false)}
                        className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer min-h-[40px] ${
                          selectedVal === false
                            ? 'bg-rose-700 text-white border-rose-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        Salah
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-5 border-t border-slate-100 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
              disabled={currentIndex === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer min-h-[44px]"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span>Sebelumnya</span>
            </button>

            {currentIndex < totalQuestions - 1 ? (
              <button
                type="button"
                onClick={() =>
                  setCurrentIndex((prev) => Math.min(totalQuestions - 1, prev + 1))
                }
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors cursor-pointer min-h-[44px]"
              >
                <span>Selanjutnya</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                id="btn-open-submit-confirm"
                onClick={() => setShowSubmitConfirm(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors cursor-pointer min-h-[44px]"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>Selesai &amp; Kumpulkan</span>
              </button>
            )}
          </div>
        </div>

        <aside className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Navigasi Nomor Soal</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {answeredCount}/{totalQuestions}
            </span>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-10 lg:grid-cols-5 gap-2">
            {orderedQuestions.map((q, idx) => {
              const answered = isQuestionAnswered(idx, answers);
              const active = idx === currentIndex;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  aria-label={`Soal nomor ${idx + 1}${
                    answered ? ' sudah dijawab' : ' belum dijawab'
                  }`}
                  className={`h-10 rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer border ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : answered
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-slate-900 inline-block" />
                Sedang dibuka
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-400 inline-block" />
                Sudah dijawab
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitConfirm(true)}
              className="w-full mt-3 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors cursor-pointer min-h-[44px]"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Kumpulkan Jawaban</span>
            </button>
          </div>
        </aside>
      </div>

      {showSubmitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-xl space-y-4">
            <h4 className="text-base font-bold text-slate-900">
              Konfirmasi Pengumpulan Jawaban
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Anda telah menjawab{' '}
              <strong className="text-slate-900 tabular-nums">{answeredCount}</strong>{' '}
              dari{' '}
              <strong className="text-slate-900 tabular-nums">{totalQuestions}</strong>{' '}
              butir soal.{' '}
              {answeredCount < totalQuestions
                ? `Masih ada ${totalQuestions - answeredCount} soal yang belum terjawab.`
                : 'Seluruh soal sudah terjawab.'}{' '}
              Yakin ingin mengakhiri dan mengirim hasil ujian sekarang?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowSubmitConfirm(false)}
                className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                id="btn-confirm-submit-exam"
                disabled={isSubmitting}
                onClick={() => void finalizeExam('manual')}
                className="px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Mengirim Nilai...' : 'Ya, Kumpulkan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {warningModalReason && !autoSubmitMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-amber-200 shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center text-amber-700 shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  Peringatan Integritas ({violations}/{SCHOOL_CONFIG.MAX_VIOLATIONS})
                </h4>
                <p className="text-xs text-slate-500">Mode pengawasan ujian aktif</p>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              Sistem mendeteksi aktivitas: <strong>{warningModalReason}</strong>. Jika
              peringatan mencapai {SCHOOL_CONFIG.MAX_VIOLATIONS} kali, ujian akan otomatis
              dihentikan dan nilai langsung dikirim.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setWarningModalReason(null)}
                className="px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl cursor-pointer"
              >
                Saya Mengerti &amp; Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}

      {autoSubmitMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-xl text-center space-y-3">
            <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" aria-hidden="true" />
            <h4 className="text-base font-bold text-slate-900">Mengakhiri Ujian</h4>
            <p className="text-sm text-slate-600 leading-relaxed">{autoSubmitMessage}</p>
          </div>
        </div>
      )}
    </section>
  );
}
