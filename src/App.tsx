/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { ExamInterface } from './components/ExamInterface';
import { ResultView } from './components/ResultView';
import { StudentLanding } from './components/StudentLanding';
import { TeacherAuthModal } from './components/TeacherAuthModal';
import { TeacherPanel } from './components/TeacherPanel';
import { TopBar } from './components/TopBar';
import { SCHOOL_CONFIG, STORAGE_KEYS } from './config';
import { DEFAULT_QUESTIONS } from './data/questions';
import type { ExamResult, ExamStage, Question, StudentIdentity } from './types';

export default function App() {
  const [stage, setStage] = useState<ExamStage>(1);
  const [previousStage, setPreviousStage] = useState<ExamStage>(1);
  const [student, setStudent] = useState<StudentIdentity | null>(null);
  const [examResult, setExamResult] = useState<ExamResult | null>(null);

  const [questions, setQuestions] = useState<Question[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.QUESTIONS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === DEFAULT_QUESTIONS.length) {
          return parsed as Question[];
        }
      }
    } catch {
      // Fallback to default questions
    }
    return DEFAULT_QUESTIONS;
  });

  const [allowReview, setAllowReview] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.ALLOW_REVIEW) === 'true';
    } catch {
      return false;
    }
  });

  const [strictSecurityMode, setStrictSecurityMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.STRICT_MODE);
      if (saved !== null) return saved === 'true';
    } catch {
      // Fallback to true
    }
    return true;
  });

  const [isTeacherAuthenticated, setIsTeacherAuthenticated] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const handleOpenTeacherPanel = () => {
    if (isTeacherAuthenticated) {
      setPreviousStage(stage);
      setStage(4);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setShowAuthModal(true);
    }
  };

  const handleBackToStudentView = () => {
    setStage(previousStage === 4 ? 1 : previousStage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartExam = (identity: StudentIdentity) => {
    setStudent(identity);
    setStage(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinishExam = (result: ExamResult) => {
    setExamResult(result);
    setStage(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRestart = () => {
    setExamResult(null);
    setStage(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateQuestion = (updated: Question) => {
    setQuestions((prev) => {
      const next = prev.map((q) => (q.id === updated.id ? updated : q));
      try {
        localStorage.setItem(STORAGE_KEYS.QUESTIONS, JSON.stringify(next));
      } catch {
        // Ignore storage write error
      }
      return next;
    });
  };

  const handleResetDefaultQuestions = () => {
    setQuestions(DEFAULT_QUESTIONS);
    try {
      localStorage.setItem(STORAGE_KEYS.QUESTIONS, JSON.stringify(DEFAULT_QUESTIONS));
    } catch {
      // Ignore storage write error
    }
  };

  const handleToggleAllowReview = (next: boolean) => {
    setAllowReview(next);
    try {
      localStorage.setItem(STORAGE_KEYS.ALLOW_REVIEW, String(next));
    } catch {
      // Ignore storage write error
    }
  };

  const handleToggleStrictMode = (next: boolean) => {
    setStrictSecurityMode(next);
    try {
      localStorage.setItem(STORAGE_KEYS.STRICT_MODE, String(next));
    } catch {
      // Ignore storage write error
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        currentStage={stage}
        onOpenTeacherPanel={handleOpenTeacherPanel}
        onBackToStudentView={handleBackToStudentView}
      />

      <main className="flex-1">
        {stage === 1 && (
          <StudentLanding
            onStartExam={handleStartExam}
            initialIdentity={student || undefined}
            strictSecurityMode={strictSecurityMode}
            totalQuestions={questions.length}
          />
        )}

        {stage === 2 && student && (
          <ExamInterface
            student={student}
            questions={questions}
            strictSecurityMode={strictSecurityMode}
            onFinishExam={handleFinishExam}
          />
        )}

        {stage === 3 && examResult && (
          <ResultView
            result={examResult}
            questions={questions}
            allowReview={allowReview}
            onRestart={handleRestart}
          />
        )}

        {stage === 4 && (
          <TeacherPanel
            questions={questions}
            onUpdateQuestion={handleUpdateQuestion}
            onResetDefaultQuestions={handleResetDefaultQuestions}
            allowReview={allowReview}
            onToggleAllowReview={handleToggleAllowReview}
            strictSecurityMode={strictSecurityMode}
            onToggleStrictSecurityMode={handleToggleStrictMode}
          />
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 py-5 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span className="font-semibold text-slate-700">{SCHOOL_CONFIG.SEKOLAH}</span>
          <span>
            {SCHOOL_CONFIG.MATA_PELAJARAN} · Kelas {SCHOOL_CONFIG.KELAS} · KKTP{' '}
            {SCHOOL_CONFIG.KKTP}
          </span>
        </div>
      </footer>

      <TeacherAuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          setIsTeacherAuthenticated(true);
          setShowAuthModal(false);
          setPreviousStage(stage);
          setStage(4);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}
