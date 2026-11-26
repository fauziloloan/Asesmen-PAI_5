import { Save, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type {
  CognitiveLevel,
  DifficultyLevel,
  Question,
  QuestionOption,
  StatementItem,
} from '../types';

interface QuestionEditorModalProps {
  question: Question | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updated: Question) => void;
}

export function QuestionEditorModal({
  question,
  isOpen,
  onClose,
  onSave,
}: QuestionEditorModalProps) {
  const [elemen, setElemen] = useState('');
  const [topic, setTopic] = useState('');
  const [levelKognitif, setLevelKognitif] = useState<CognitiveLevel>('L1');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('Mudah');
  const [tujuanPembelajaran, setTujuanPembelajaran] = useState('');
  const [indikatorSoal, setIndikatorSoal] = useState('');
  const [text, setText] = useState('');
  const [explanation, setExplanation] = useState('');
  const [options, setOptions] = useState<QuestionOption[]>([]);
  const [correctPg, setCorrectPg] = useState('A');
  const [correctPgk, setCorrectPgk] = useState<string[]>([]);
  const [statements, setStatements] = useState<StatementItem[]>([]);

  useEffect(() => {
    if (!question) return;
    setElemen(question.elemen);
    setTopic(question.topic);
    setLevelKognitif(question.levelKognitif);
    setDifficulty(question.difficulty);
    setTujuanPembelajaran(question.tujuanPembelajaran);
    setIndikatorSoal(question.indikatorSoal);
    setText(question.text);
    setExplanation(question.explanation);
    setOptions(question.options ? JSON.parse(JSON.stringify(question.options)) : []);
    setCorrectPg(typeof question.correctAnswer === 'string' ? question.correctAnswer : 'A');
    setCorrectPgk(Array.isArray(question.correctAnswer) ? [...question.correctAnswer] : []);
    setStatements(
      question.statements ? JSON.parse(JSON.stringify(question.statements)) : [],
    );
  }, [question]);

  if (!isOpen || !question) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const updated: Question = {
      ...question,
      elemen: elemen.trim(),
      topic: topic.trim(),
      levelKognitif,
      difficulty,
      tujuanPembelajaran: tujuanPembelajaran.trim(),
      indikatorSoal: indikatorSoal.trim(),
      text: text.trim(),
      explanation: explanation.trim(),
      options: question.type === 'pg' || question.type === 'pgk' ? options : undefined,
      statements: question.type === 'pgk_kategori' ? statements : undefined,
      correctAnswer:
        question.type === 'pg'
          ? correctPg
          : question.type === 'pgk'
            ? correctPgk
            : undefined,
    };
    onSave(updated);
    onClose();
  };

  const togglePgkAnswer = (optId: string) => {
    setCorrectPgk((prev) =>
      prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId],
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-6 border border-slate-200 shadow-xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Sunting Butir Soal #{question.id}
            </h3>
            <p className="text-xs text-slate-500">
              Perubahan disimpan ke penyimpanan lokal browser guru.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup editor soal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto py-4 space-y-4 pr-1 flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Elemen / CP
              </label>
              <input
                type="text"
                value={elemen}
                onChange={(e) => setElemen(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Topik / Materi Pokok
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Level Kognitif
              </label>
              <select
                value={levelKognitif}
                onChange={(e) => setLevelKognitif(e.target.value as CognitiveLevel)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none"
              >
                <option value="L1">L1 (LOTS)</option>
                <option value="L2">L2 (MOTS)</option>
                <option value="L3">L3 (HOTS)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tingkat Kesukaran
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none"
              >
                <option value="Mudah">Mudah</option>
                <option value="Sedang">Sedang</option>
                <option value="Sukar">Sukar</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tujuan Pembelajaran
            </label>
            <input
              type="text"
              value={tujuanPembelajaran}
              onChange={(e) => setTujuanPembelajaran(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Indikator Soal
            </label>
            <textarea
              rows={2}
              value={indikatorSoal}
              onChange={(e) => setIndikatorSoal(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Teks Pertanyaan
            </label>
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            />
          </div>

          {(question.type === 'pg' || question.type === 'pgk') && options.length > 0 && (
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700">
                Pilihan Jawaban &amp; Kunci
              </span>
              {options.map((opt, idx) => {
                const isSelected =
                  question.type === 'pg'
                    ? correctPg === opt.id
                    : correctPgk.includes(opt.id);
                return (
                  <div key={opt.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        question.type === 'pg'
                          ? setCorrectPg(opt.id)
                          : togglePgkAnswer(opt.id)
                      }
                      className={`w-9 h-9 rounded-lg text-xs font-bold shrink-0 border cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      {opt.id}
                    </button>
                    <input
                      type="text"
                      value={opt.text}
                      onChange={(e) => {
                        const next = [...options];
                        next[idx] = { ...opt, text: e.target.value };
                        setOptions(next);
                      }}
                      className="flex-1 px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {question.type === 'pgk_kategori' && statements.length > 0 && (
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700">
                Pernyataan Benar / Salah
              </span>
              {statements.map((st, idx) => (
                <div key={st.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={st.text}
                    onChange={(e) => {
                      const next = [...statements];
                      next[idx] = { ...st, text: e.target.value };
                      setStatements(next);
                    }}
                    className="flex-1 px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                  />
                  <select
                    value={st.correctAnswer ? 'true' : 'false'}
                    onChange={(e) => {
                      const next = [...statements];
                      next[idx] = { ...st, correctAnswer: e.target.value === 'true' };
                      setStatements(next);
                    }}
                    className="px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="true">Benar</option>
                    <option value="false">Salah</option>
                  </select>
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Pembahasan
            </label>
            <textarea
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl cursor-pointer"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
