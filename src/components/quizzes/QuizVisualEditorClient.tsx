'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  ListChecks,
  Loader2,
  MonitorPlay,
  Pencil,
  Plus,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { SlideThumbnail } from '@/components/slides/SlideThumbnail';
import { getSubjectAccentStyle } from '@/lib/theme';
import type { QuizFull, SessionRow, SubjectRow } from '@/types/database';

interface QuizVisualEditorClientProps {
  subject: SubjectRow;
  session: SessionRow;
  initialQuizzes: QuizFull[];
}

interface DraftOption {
  uid: string;
  label: string;
  is_correct: boolean;
}

interface DraftQuestion {
  uid: string;
  prompt: string;
  options: DraftOption[];
}

const TIME_PRESETS = [30, 45, 60, 90, 120, 180] as const;

function makeUid(): string {
  return Math.random().toString(36).slice(2, 10);
}

function createEmptyQuestion(): DraftQuestion {
  return {
    uid: makeUid(),
    prompt: '',
    options: [
      { uid: makeUid(), label: '', is_correct: true },
      { uid: makeUid(), label: '', is_correct: false },
      { uid: makeUid(), label: '', is_correct: false },
      { uid: makeUid(), label: '', is_correct: false },
    ],
  };
}

export function QuizVisualEditorClient({
  subject,
  session,
  initialQuizzes,
}: QuizVisualEditorClientProps) {
  const [quizzes, setQuizzes] = useState<QuizFull[]>(initialQuizzes);

  // Estado del editor modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [quizTitle, setQuizTitle] = useState('');
  const [afterSlideIndex, setAfterSlideIndex] = useState<number>(1);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState<number>(60);
  const [questions, setQuestions] = useState<DraftQuestion[]>([
    createEmptyQuestion(),
  ]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const slideCount = useMemo(() => {
    const maxQuizSlide = quizzes.reduce(
      (max, q) => Math.max(max, q.after_slide_index),
      0
    );
    return Math.max(session.total_slides || 0, maxQuizSlide, 1);
  }, [session.total_slides, quizzes]);

  const quizzesBySlide = useMemo(() => {
    const map = new Map<number, QuizFull[]>();
    for (const q of quizzes) {
      const list = map.get(q.after_slide_index) ?? [];
      list.push(q);
      map.set(q.after_slide_index, list);
    }
    return map;
  }, [quizzes]);

  function openNewQuizAfterSlide(slideNumber: number) {
    setEditingQuizId(null);
    const existingOnSlide = quizzesBySlide.get(slideNumber)?.length ?? 0;
    setQuizTitle(
      existingOnSlide === 0
        ? `Quiz — Diapositiva ${slideNumber}`
        : `Quiz ${existingOnSlide + 1} — Diapositiva ${slideNumber}`
    );
    setAfterSlideIndex(slideNumber);
    setTimeLimitSeconds(60);
    setQuestions([createEmptyQuestion()]);
    setFormError(null);
    setEditorOpen(true);
  }

  function openEditQuiz(quiz: QuizFull) {
    setEditingQuizId(quiz.id);
    setQuizTitle(quiz.title);
    setAfterSlideIndex(quiz.after_slide_index);
    setTimeLimitSeconds(quiz.time_limit_seconds);
    setQuestions(
      quiz.questions.length > 0
        ? quiz.questions.map((q) => ({
            uid: q.id,
            prompt: q.prompt,
            options: q.options.map((opt) => ({
              uid: opt.id,
              label: opt.label,
              is_correct: opt.is_correct,
            })),
          }))
        : [createEmptyQuestion()]
    );
    setFormError(null);
    setEditorOpen(true);
  }

  function addQuestion() {
    setQuestions((prev) => [...prev, createEmptyQuestion()]);
  }

  function removeQuestion(qIndex: number) {
    setQuestions((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== qIndex)
    );
  }

  function moveQuestion(qIndex: number, direction: -1 | 1) {
    setQuestions((prev) => {
      const target = qIndex + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(qIndex, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function updateQuestionPrompt(qIndex: number, prompt: string) {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === qIndex ? { ...q, prompt } : q))
    );
  }

  function addOptionToQuestion(qIndex: number) {
    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === qIndex
          ? {
              ...q,
              options: [
                ...q.options,
                { uid: makeUid(), label: '', is_correct: false },
              ],
            }
          : q
      )
    );
  }

  function removeOptionFromQuestion(qIndex: number, optIndex: number) {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex || q.options.length <= 2) return q;
        const removedWasCorrect = q.options[optIndex]?.is_correct;
        const remaining = q.options.filter((_, oIdx) => oIdx !== optIndex);
        if (removedWasCorrect && remaining.length > 0) {
          remaining[0] = { ...remaining[0], is_correct: true };
        }
        return { ...q, options: remaining };
      })
    );
  }

  function updateOptionLabel(qIndex: number, optIndex: number, label: string) {
    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === qIndex
          ? {
              ...q,
              options: q.options.map((opt, oIdx) =>
                oIdx === optIndex ? { ...opt, label } : opt
              ),
            }
          : q
      )
    );
  }

  function selectSingleCorrectOption(qIndex: number, optIndex: number) {
    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === qIndex
          ? {
              ...q,
              options: q.options.map((opt, oIdx) => ({
                ...opt,
                is_correct: oIdx === optIndex,
              })),
            }
          : q
      )
    );
  }

  async function handleSaveQuiz(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    try {
      const endpoint = editingQuizId
        ? `/api/profesor/sessions/${session.id}/quizzes/${editingQuizId}`
        : `/api/profesor/sessions/${session.id}/quizzes`;
      const method = editingQuizId ? 'PUT' : 'POST';

      const existingCountAtSlide =
        quizzesBySlide.get(afterSlideIndex)?.length ?? 0;

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: quizTitle,
          after_slide_index: afterSlideIndex,
          time_limit_seconds: timeLimitSeconds,
          sort_order: existingCountAtSlide,
          questions: questions.map((q) => ({
            prompt: q.prompt,
            options: q.options.map((opt) => ({
              label: opt.label,
              is_correct: opt.is_correct,
            })),
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'No se pudo guardar el quiz.');
        return;
      }

      const savedQuiz = data.quiz as QuizFull;
      setQuizzes((prev) => {
        const next = editingQuizId
          ? prev.map((q) => (q.id === savedQuiz.id ? savedQuiz : q))
          : [...prev, savedQuiz];

        return next.sort((a, b) => {
          if (a.after_slide_index !== b.after_slide_index) {
            return a.after_slide_index - b.after_slide_index;
          }
          return a.sort_order - b.sort_order;
        });
      });

      setEditorOpen(false);
      setFeedbackBanner(
        `Quiz "${savedQuiz.title}" guardado después de la diapositiva ${savedQuiz.after_slide_index}.`
      );
      setTimeout(() => setFeedbackBanner(null), 4000);
    } catch {
      setFormError('Error de red al guardar el quiz.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteQuiz(quiz: QuizFull) {
    const ok = window.confirm(
      `¿Eliminar el quiz "${quiz.title}" (después de diapositiva ${quiz.after_slide_index})?`
    );
    if (!ok) return;

    try {
      const res = await fetch(
        `/api/profesor/sessions/${session.id}/quizzes/${quiz.id}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setQuizzes((prev) => prev.filter((q) => q.id !== quiz.id));
        setFeedbackBanner('Quiz eliminado correctamente.');
        setTimeout(() => setFeedbackBanner(null), 3500);
      }
    } catch {
      // Ignorar fallo de red
    }
  }

  const themeStyle = getSubjectAccentStyle(subject.accent_color);

  return (
    <div style={themeStyle} className="space-y-8">
      {/* Encabezado de navegación y accesos rápidos */}
      <div className="rounded-2xl border border-white/10 bg-[#11131A] p-6">
        <Link
          href={`/materias/${subject.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a sesiones de {subject.name}
        </Link>

        <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-accent rounded-lg px-2.5 py-0.5 font-mono text-xs font-semibold">
                Editor Visual de Quizzes
              </span>
              <span className="font-mono text-xs text-zinc-400">
                {session.total_slides} diapositivas · {quizzes.length}{' '}
                {quizzes.length === 1 ? 'quiz configurado' : 'quizzes configurados'}
              </span>
            </div>
            <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-white">
              {session.title}
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Selecciona cualquier diapositiva de la presentación para insertar, editar o reubicar quizzes interactivos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/profesor/sesiones/${session.id}/proyector`}
              target="_blank"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#171B27] px-3.5 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
            >
              <MonitorPlay className="h-4 w-4" />
              Vista proyector
            </Link>
            <Link
              href={`/profesor/sesiones/${session.id}/control`}
              className="btn-accent inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
            >
              <Smartphone className="h-4 w-4" />
              Abrir control remoto
            </Link>
          </div>
        </div>
      </div>

      {feedbackBanner && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <Check className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{feedbackBanner}</span>
        </div>
      )}

      {!session.pdf_public_url && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          Esta sesión aún no tiene un PDF sincronizado desde Google Slides. Puedes configurar quizzes por número de diapositiva desde ahora o sincronizar primero la presentación desde el panel de la materia.
        </div>
      )}

      {/* Cuadrícula / Línea visual de miniaturas de diapositivas con inserción de quizzes */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: slideCount }, (_, i) => i + 1).map(
          (slideNumber) => {
            const attachedQuizzes = quizzesBySlide.get(slideNumber) ?? [];
            const hasQuizzes = attachedQuizzes.length > 0;

            return (
              <div
                key={slideNumber}
                className={`flex flex-col justify-between rounded-2xl border bg-[#11131A] p-4 transition ${
                  hasQuizzes
                    ? 'card-accent-glow'
                    : 'border-white/8 hover:border-white/18'
                }`}
              >
                <div>
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="rounded-md bg-white/8 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-200">
                      Diapositiva {slideNumber}
                    </span>
                    {hasQuizzes && (
                      <span className="badge-accent inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold">
                        <ListChecks className="h-3 w-3" />
                        {attachedQuizzes.length}{' '}
                        {attachedQuizzes.length === 1 ? 'quiz' : 'quizzes'}
                      </span>
                    )}
                  </div>

                  <SlideThumbnail
                    pdfUrl={session.pdf_public_url}
                    pageNumber={slideNumber}
                    width={320}
                  />

                  {/* Tarjetas de quizzes anclados después de esta diapositiva */}
                  {hasQuizzes && (
                    <div className="mt-3 space-y-2">
                      {attachedQuizzes.map((qz) => (
                        <div
                          key={qz.id}
                          className="rounded-xl border border-white/10 bg-[#171B28] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-white">
                                {qz.title}
                              </p>
                              <p className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-zinc-400">
                                <span>
                                  {qz.questions.length}{' '}
                                  {qz.questions.length === 1
                                    ? 'pregunta'
                                    : 'preguntas'}
                                </span>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {qz.time_limit_seconds}s
                                </span>
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditQuiz(qz)}
                                className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
                                title="Editar o reubicar quiz"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteQuiz(qz)}
                                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-300"
                                title="Eliminar quiz"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openNewQuizAfterSlide(slideNumber)}
                  className="mt-3.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-white/35 hover:bg-white/[0.06] hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar quiz después de diapositiva {slideNumber}
                </button>
              </div>
            );
          }
        )}
      </div>

      {/* Modal completo de configuración del Quiz */}
      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
        >
          <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#121520] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  {editingQuizId
                    ? 'Editar quiz interactivo'
                    : `Nuevo quiz después de diapositiva ${afterSlideIndex}`}
                </h2>
                <p className="text-xs text-zinc-400">
                  Cada pregunta es de opción múltiple con exactamente una respuesta correcta.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                disabled={saving}
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveQuiz}
              className="flex-1 space-y-6 overflow-y-auto px-6 py-5"
            >
              {/* Metadatos del quiz */}
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-white/8 bg-[#0B0D14] p-4 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Título del quiz *
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Comprobación de conceptos clave"
                    value={quizTitle}
                    onChange={(e) => setQuizTitle(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#141824] px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Ubicación (después de) *
                  </label>
                  <select
                    value={afterSlideIndex}
                    onChange={(e) => setAfterSlideIndex(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/12 bg-[#141824] px-3 py-2.5 font-mono text-sm text-white outline-none focus:border-blue-500"
                  >
                    {Array.from(
                      { length: Math.max(slideCount, afterSlideIndex, 30) },
                      (_, i) => i + 1
                    ).map((num) => (
                      <option key={num} value={num}>
                        Diapositiva {num}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Tiempo límite (seg) *
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={3600}
                    value={timeLimitSeconds}
                    onChange={(e) =>
                      setTimeLimitSeconds(Math.max(5, Number(e.target.value)))
                    }
                    className="w-full rounded-xl border border-white/12 bg-[#141824] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:col-span-12">
                  <span className="mr-1 text-[11px] text-zinc-500">
                    Ajuste rápido de tiempo:
                  </span>
                  {TIME_PRESETS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTimeLimitSeconds(sec)}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition ${
                        timeLimitSeconds === sec
                          ? 'badge-accent font-semibold'
                          : 'border-white/10 bg-[#141824] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Lista dinámica de preguntas */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">
                    Preguntas del quiz ({questions.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="badge-accent inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar pregunta
                  </button>
                </div>

                {questions.map((question, qIndex) => (
                  <div
                    key={question.uid}
                    className="rounded-2xl border border-white/10 bg-[#0D1018] p-4 sm:p-5"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-white/6 pb-3">
                      <span className="font-mono text-xs font-semibold text-zinc-300">
                        Pregunta {qIndex + 1} de {questions.length}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveQuestion(qIndex, -1)}
                          disabled={qIndex === 0}
                          title="Subir pregunta"
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/8 hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveQuestion(qIndex, 1)}
                          disabled={qIndex === questions.length - 1}
                          title="Bajar pregunta"
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/8 hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        {questions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeQuestion(qIndex)}
                            title="Eliminar pregunta"
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3.5">
                      <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                        Enunciado de la pregunta *
                      </label>
                      <input
                        type="text"
                        placeholder="Escribe la pregunta clara y concisa..."
                        value={question.prompt}
                        onChange={(e) =>
                          updateQuestionPrompt(qIndex, e.target.value)
                        }
                        className="w-full rounded-xl border border-white/12 bg-[#151926] px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                        required
                      />
                    </div>

                    <div className="mt-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-zinc-400">
                          Opciones de respuesta (marca el círculo de la única respuesta correcta)
                        </span>
                        <button
                          type="button"
                          onClick={() => addOptionToQuestion(qIndex)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#171B28] px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/10"
                        >
                          <Plus className="h-3 w-3" />
                          Agregar opción
                        </button>
                      </div>

                      {question.options.map((opt, optIndex) => {
                        const letter = String.fromCharCode(65 + optIndex);
                        return (
                          <div
                            key={opt.uid}
                            className={`flex items-center gap-2.5 rounded-xl border p-2 transition ${
                              opt.is_correct
                                ? 'border-emerald-500/45 bg-emerald-500/8'
                                : 'border-white/8 bg-[#131722]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                selectSingleCorrectOption(qIndex, optIndex)
                              }
                              title="Marcar como respuesta correcta única"
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold transition ${
                                opt.is_correct
                                  ? 'border-emerald-400 bg-emerald-500 text-zinc-950'
                                  : 'border-white/20 bg-[#0C0E15] text-zinc-400 hover:border-white/40'
                              }`}
                            >
                              {opt.is_correct ? (
                                <CheckCircle2 className="h-4 w-4" />
                              ) : (
                                letter
                              )}
                            </button>

                            <input
                              type="text"
                              placeholder={`Opción ${letter}...`}
                              value={opt.label}
                              onChange={(e) =>
                                updateOptionLabel(
                                  qIndex,
                                  optIndex,
                                  e.target.value
                                )
                              }
                              className="flex-1 bg-transparent px-2 py-1 text-sm text-white placeholder-zinc-600 outline-none"
                              required
                            />

                            {opt.is_correct && (
                              <span className="hidden rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 sm:inline">
                                Correcta
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                removeOptionFromQuestion(qIndex, optIndex)
                              }
                              disabled={question.options.length <= 2}
                              title="Quitar opción (mínimo 2)"
                              className="rounded-lg p-1.5 text-zinc-500 transition hover:text-red-300 disabled:opacity-25"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={addQuestion}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.02] py-3 text-xs font-medium text-zinc-300 transition hover:border-white/30 hover:bg-white/[0.05] hover:text-white"
                >
                  <Plus className="h-4 w-4" />
                  Añadir otra pregunta a este quiz
                </button>
              </div>

              {formError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="sticky bottom-0 flex justify-end gap-3 border-t border-white/8 bg-[#121520] pt-4">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  disabled={saving}
                  className="rounded-xl border border-white/10 bg-[#1A1E2B] px-4 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-accent inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Guardando quiz...
                    </>
                  ) : editingQuizId ? (
                    'Actualizar quiz'
                  ) : (
                    'Guardar quiz'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
