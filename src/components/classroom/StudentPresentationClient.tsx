'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Hand,
  ListChecks,
  Loader2,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Radio,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { QuizResultsDashboard } from '@/components/quizzes/QuizResultsDashboard';
import { SlideCanvasViewer } from '@/components/slides/SlideCanvasViewer';
import { useSessionRealtime } from '@/hooks/useSessionRealtime';
import type { LiveSessionSnapshot } from '@/lib/session-live';
import { getSubjectAccentStyle } from '@/lib/theme';
import {
  formatTimestampTimeMx,
  isSessionInReviewMode,
} from '@/lib/timezone';
import type {
  QuizResultsDashboardData,
  SessionUser,
  SubjectRow,
} from '@/types/database';

interface StudentPresentationClientProps {
  user: SessionUser;
  subject: SubjectRow;
  initialSnapshot: LiveSessionSnapshot;
}

export function StudentPresentationClient({
  user,
  subject,
  initialSnapshot,
}: StudentPresentationClientProps) {
  const {
    session,
    resources,
    quizzesMeta,
    activeQuizPublic,
    hasSubmittedActiveQuiz,
    setHasSubmittedActiveQuiz,
    activeResultsDashboard,
    messages,
    setMessages,
    handRaises,
    setHandRaises,
    participatedQuizIds,
    setParticipatedQuizIds,
    quizTiming,
  } = useSessionRealtime({
    initialSnapshot,
    user,
    trackAsStudentPresence: user.role === 'student',
  });

  // Navegación de diapositivas y sincronización en vivo
  const [localSlideIndex, setLocalSlideIndex] = useState<number>(
    initialSnapshot.session.current_slide_index || 1
  );
  const [isFollowingLive, setIsFollowingLive] = useState<boolean>(true);

  // Menú desplegable Recursos + Panel lateral colapsable
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Chat y manos levantadas
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [handLoading, setHandLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Estado de respuestas del quiz en vivo
  const [selectedAnswers, setSelectedAnswers] = useState<
    Record<string, string>
  >({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Modal de consulta de quiz (pantalla de espera o modo repaso)
  const [inspectedQuizId, setInspectedQuizId] = useState<string | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewDashboard, setReviewDashboard] =
    useState<QuizResultsDashboardData | null>(null);
  const [waitingNotice, setWaitingNotice] = useState<string | null>(null);

  const totalSlides = Math.max(1, session.total_slides || 1);
  const inReviewMode = isSessionInReviewMode(session);

  // Al iniciar sesión en vivo o cuando el alumno está en modo Sincronizado, seguir al profesor
  useEffect(() => {
    if (session.is_live && isFollowingLive) {
      setLocalSlideIndex(session.current_slide_index || 1);
    }
  }, [session.is_live, session.current_slide_index, isFollowingLive]);

  // Al cambiar el quiz activo, limpiar selección local de respuestas
  useEffect(() => {
    setSelectedAnswers({});
    setSubmitError(null);
    if (session.active_quiz_id) {
      setInspectedQuizId(null);
    }
  }, [session.active_quiz_id]);

  // Autoscroll suave del chat al recibir nuevos mensajes
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const liveQuizOverlayVisible =
    session.is_live &&
    Boolean(session.active_quiz_id) &&
    quizTiming.effectivePhase !== 'idle';

  function navigateSlideManually(targetSlide: number) {
    const clamped = Math.min(Math.max(1, targetSlide), totalSlides);
    setLocalSlideIndex(clamped);
    if (session.is_live && clamped !== session.current_slide_index) {
      setIsFollowingLive(false);
    } else if (session.is_live && clamped === session.current_slide_index) {
      setIsFollowingLive(true);
    }
  }

  function returnToLiveSync() {
    setIsFollowingLive(true);
    setLocalSlideIndex(session.current_slide_index || 1);
  }

  // Soporte para flechas de teclado izquierda / derecha
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (liveQuizOverlayVisible || inspectedQuizId) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigateSlideManually(localSlideIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigateSlideManually(localSlideIndex - 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    localSlideIndex,
    totalSlides,
    session.is_live,
    session.current_slide_index,
    liveQuizOverlayVisible,
    inspectedQuizId,
  ]);

  // Posición propia en la cola FIFO de manos levantadas
  const ownHandInfo = useMemo(() => {
    const idx = handRaises.findIndex((h) => h.student_id === user.id);
    if (idx === -1) return null;
    return {
      handRaise: handRaises[idx],
      queuePosition: idx + 1,
    };
  }, [handRaises, user.id]);

  async function handleToggleHand() {
    if (user.role !== 'student') return;
    setHandLoading(true);

    try {
      const action = ownHandInfo ? 'cancel' : 'raise';
      const res = await fetch(`/api/sessions/${session.id}/hands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });

      const data = await res.json();
      if (res.ok) {
        if (action === 'raise' && data.hand_raise) {
          setHandRaises((prev) =>
            prev.some((h) => h.id === data.hand_raise.id)
              ? prev
              : [...prev, data.hand_raise]
          );
        } else if (action === 'cancel') {
          setHandRaises((prev) =>
            prev.filter((h) => h.student_id !== user.id)
          );
        }
      }
    } catch {
      // Silenciar fallo transitorio
    } finally {
      setHandLoading(false);
    }
  }

  async function handleSendChatMessage(e: FormEvent) {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean || sendingChat) return;

    setSendingChat(true);
    try {
      const res = await fetch(`/api/sessions/${session.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: clean }),
      });

      const data = await res.json();
      if (res.ok && data.message) {
        setChatInput('');
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id)
            ? prev
            : [...prev, data.message]
        );
      }
    } catch {
      // Silenciar error de red
    } finally {
      setSendingChat(false);
    }
  }

  async function handleDeleteOwnMessage(messageId: string) {
    try {
      const res = await fetch(
        `/api/sessions/${session.id}/messages/${messageId}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
    } catch {
      // Ignorar fallo
    }
  }

  async function handleSubmitQuizAnswers(e: FormEvent) {
    e.preventDefault();
    if (!activeQuizPublic || submittingQuiz || hasSubmittedActiveQuiz) return;

    setSubmittingQuiz(true);
    setSubmitError(null);

    try {
      const res = await fetch(
        `/api/sessions/${session.id}/quizzes/${activeQuizPublic.id}/submit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answers: selectedAnswers }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || 'No se pudieron enviar tus respuestas.');
        return;
      }

      setHasSubmittedActiveQuiz(true);
      setParticipatedQuizIds((prev) =>
        prev.includes(activeQuizPublic.id)
          ? prev
          : [...prev, activeQuizPublic.id]
      );
    } catch {
      setSubmitError('Error de conexión al enviar tus respuestas.');
    } finally {
      setSubmittingQuiz(false);
    }
  }

  async function handleOpenQuizMarker(quizId: string) {
    setInspectedQuizId(quizId);
    setReviewDashboard(null);
    setWaitingNotice(null);

    // Si la sesión no está en modo repaso y este quiz aún no está en resultados
    if (!inReviewMode && user.role === 'student') {
      setWaitingNotice(
        'Debes aguardar a que el profesor inicie la sesión en vivo y dispare esta actividad para responderla.'
      );
      return;
    }

    setReviewLoading(true);
    try {
      const res = await fetch(
        `/api/sessions/${session.id}/quizzes/${quizId}/results`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) {
        setWaitingNotice(
          data.error ||
            'Aguarda a que el profesor inicie la sesión y dispare esta actividad.'
        );
        return;
      }
      setReviewDashboard(data.dashboard as QuizResultsDashboardData);
    } catch {
      setWaitingNotice('No se pudo consultar la información del quiz.');
    } finally {
      setReviewLoading(false);
    }
  }

  const themeStyle = getSubjectAccentStyle(subject.accent_color);
  const quizzesForCurrentSlide = quizzesMeta.filter(
    (q) => q.after_slide_index === localSlideIndex
  );

  return (
    <div
      style={themeStyle}
      className="flex h-screen flex-col overflow-hidden bg-[#090A0F] text-[#F3F4F8]"
    >
      {/* Barra superior limpia (Desktop-First) */}
      <header className="relative z-30 flex h-15 shrink-0 items-center justify-between gap-3 border-b border-white/8 bg-[#0E1018] px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={`/materias/${subject.id}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#161A26] text-zinc-300 transition hover:bg-white/10 hover:text-white"
            title="Volver a la materia"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: 'var(--subject-accent)' }}
              />
              <span className="truncate text-xs font-medium text-zinc-400">
                {subject.name} · Grupo {subject.group_code}
              </span>
            </div>
            <h1 className="truncate text-sm font-semibold text-white">
              {session.title}
            </h1>
          </div>
        </div>

        {/* Controles centrales/derechos: Contador, Recursos, Sesión en vivo y Panel lateral */}
        <div className="flex shrink-0 items-center gap-2.5">
          {/* Indicador de diapositiva */}
          <span className="rounded-lg border border-white/10 bg-[#151824] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-200">
            {localSlideIndex} / {totalSlides}
          </span>

          {/* Botón desplegable discreto "Recursos" */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setResourcesOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#151824] px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Recursos</span>
              {resources.length > 0 && (
                <span className="rounded-full bg-white/12 px-1.5 py-0.2 font-mono text-[10px] text-white">
                  {resources.length}
                </span>
              )}
            </button>

            {resourcesOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setResourcesOpen(false)}
                />
                <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-white/12 bg-[#151926] p-3 shadow-2xl">
                  <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Enlaces de apoyo de la sesión
                  </p>
                  {resources.length === 0 ? (
                    <p className="px-2 py-3 text-xs text-zinc-500">
                      No hay recursos externos adjuntos en esta sesión.
                    </p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {resources.map((resItem) => (
                        <li key={resItem.id}>
                          <a
                            href={resItem.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setResourcesOpen(false)}
                            className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/8 hover:text-white"
                          >
                            <span className="truncate">{resItem.title}</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Botón dinámico "Sesión en vivo" — visible únicamente cuando is_live === true */}
          {session.is_live &&
            (isFollowingLive ? (
              <div className="badge-accent inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold">
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                <span>En vivo · Sincronizado</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={returnToLiveSync}
                className="ring-accent-pulse inline-flex animate-pulse items-center gap-1.5 rounded-xl border bg-[#171B29] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
              >
                <Radio
                  className="h-3.5 w-3.5"
                  style={{ color: 'var(--subject-accent)' }}
                />
                <span>
                  Volver a sesión en vivo (Diap. {session.current_slide_index})
                </span>
              </button>
            ))}

          {/* Alternar panel lateral de interacción */}
          <button
            type="button"
            onClick={() => setSidebarOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#151824] px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
            title={
              sidebarOpen
                ? 'Ocultar panel de participación'
                : 'Mostrar chat y participación'
            }
          >
            {sidebarOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
            <span className="hidden md:inline">Participación</span>
          </button>
        </div>
      </header>

      {/* Cuerpo principal: Visor de diapositivas + Panel lateral colapsable */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Área central de diapositivas */}
        <div className="flex min-w-0 flex-1 flex-col justify-between p-3 sm:p-5">
          <div className="min-h-0 flex-1">
            <SlideCanvasViewer
              pdfUrl={session.pdf_public_url}
              slideIndex={localSlideIndex}
              totalSlides={totalSlides}
            />
          </div>

          {/* Barra inferior de controles de navegación y marcadores de quiz */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/8 bg-[#10131C] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigateSlideManually(localSlideIndex - 1)}
                disabled={localSlideIndex <= 1}
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#171B28] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </button>

              <button
                type="button"
                onClick={() => navigateSlideManually(localSlideIndex + 1)}
                disabled={localSlideIndex >= totalSlides}
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#171B28] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-35"
              >
                Siguiente
                <ChevronRight className="h-4 w-4" />
              </button>

              {!session.is_live && inReviewMode && (
                <span className="ml-2 hidden rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-400 sm:inline-block">
                  Modo repaso · Navegación libre
                </span>
              )}
            </div>

            {/* Marcadores discretos de quizzes (de la diapositiva actual o todos en modo repaso) */}
            <div className="flex flex-wrap items-center gap-2">
              {(inReviewMode ? quizzesMeta : quizzesForCurrentSlide).map(
                (qz) => {
                  const answered = participatedQuizIds.includes(qz.id);
                  return (
                    <button
                      key={qz.id}
                      type="button"
                      onClick={() => handleOpenQuizMarker(qz.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        answered
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                          : 'badge-accent hover:brightness-110'
                      }`}
                    >
                      <ListChecks className="h-3.5 w-3.5" />
                      <span>
                        {qz.title} (Diap. {qz.after_slide_index})
                      </span>
                    </button>
                  );
                }
              )}
            </div>
          </div>
        </div>

        {/* Panel lateral colapsable de interacción en vivo */}
        {sidebarOpen && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-white/8 bg-[#0E111A] lg:w-96">
            {/* Bloque superior: Levantar la mano */}
            {user.role === 'student' && (
              <div className="border-b border-white/8 p-4">
                <button
                  type="button"
                  onClick={handleToggleHand}
                  disabled={handLoading}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                    ownHandInfo
                      ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                      : 'btn-accent'
                  }`}
                >
                  <Hand className="h-4 w-4" />
                  {ownHandInfo
                    ? `Bajar mi mano (Turno #${ownHandInfo.queuePosition} en cola)`
                    : 'Levantar la mano'}
                </button>
                {ownHandInfo && (
                  <p className="mt-2 text-center text-[11px] text-amber-300/90">
                    El profesor recibió tu aviso. Estás en la posición{' '}
                    <strong>#{ownHandInfo.queuePosition}</strong> de espera.
                  </p>
                )}
              </div>
            )}

            {/* Cabecera del Chat Público */}
            <div className="flex items-center justify-between border-b border-white/6 px-4 py-3">
              <div className="flex items-center gap-2">
                <MessageSquare
                  className="h-4 w-4"
                  style={{ color: 'var(--subject-accent)' }}
                />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  Chat Público de Clase
                </h2>
              </div>
              <span className="font-mono text-[11px] text-zinc-500">
                {messages.length} msj
              </span>
            </div>

            {/* Lista de mensajes en vivo */}
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500">
                  Escribe tus dudas o comentarios sobre la clase. Tu nombre completo será visible para el grupo.
                </div>
              ) : (
                messages.map((msg) => {
                  const isOwn = msg.user_id === user.id;
                  const canDelete = isOwn || user.role === 'professor';

                  return (
                    <div
                      key={msg.id}
                      className={`group rounded-xl border p-3 ${
                        msg.author_role === 'professor'
                          ? 'border-amber-500/30 bg-amber-500/[0.07]'
                          : isOwn
                            ? 'border-white/14 bg-[#171B28]'
                            : 'border-white/8 bg-[#121520]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-xs font-semibold ${
                            msg.author_role === 'professor'
                              ? 'text-amber-300'
                              : 'text-zinc-200'
                          }`}
                        >
                          {msg.author_name}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono text-[10px] text-zinc-500">
                            {formatTimestampTimeMx(msg.created_at)}
                          </span>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteOwnMessage(msg.id)}
                              title="Eliminar mensaje"
                              className="rounded p-1 text-zinc-500 opacity-75 transition hover:bg-red-500/15 hover:text-red-300"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-300">
                        {msg.content}
                      </p>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Formulario de envío de mensaje */}
            <form
              onSubmit={handleSendChatMessage}
              className="border-t border-white/8 bg-[#0B0D14] p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={600}
                  placeholder="Escribe una pregunta al grupo..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  className="flex-1 rounded-xl border border-white/10 bg-[#141722] px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatInput.trim()}
                  className="btn-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-xl disabled:opacity-40"
                  aria-label="Enviar mensaje"
                >
                  {sendingChat ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </aside>
        )}
      </div>

      {/* ====================================================================
          CAPA COMPLETA DE QUIZ EN VIVO (`countdown` -> `active` -> `results`)
         ==================================================================== */}
      {liveQuizOverlayVisible && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[#090A0F]/97 backdrop-blur-md">
          {/* 1. FASE COUNTDOWN: 3, 2, 1 */}
          {quizTiming.effectivePhase === 'countdown' && (
            <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
              <span className="badge-accent rounded-full px-4 py-1 text-xs font-semibold uppercase tracking-widest">
                Prepárate · Quiz en vivo
              </span>
              <h2 className="mt-4 text-2xl font-semibold text-white sm:text-3xl">
                {activeQuizPublic?.title ?? 'Iniciando actividad...'}
              </h2>
              <div
                key={quizTiming.countdownNumber}
                style={{ color: 'var(--subject-accent)' }}
                className="mt-8 font-mono text-8xl font-bold tracking-tight sm:text-9xl"
              >
                {quizTiming.countdownNumber}
              </div>
              <p className="mt-6 text-sm text-zinc-400">
                La actividad comenzará simultáneamente en todos los equipos...
              </p>
            </div>
          )}

          {/* 2. FASE ACTIVE: Formulario del quiz o espera tras enviar */}
          {quizTiming.effectivePhase === 'active' && (
            <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
              {/* Barra fija de reloj temporizador global */}
              <div className="sticky top-4 z-10 mb-6 flex items-center justify-between gap-4 rounded-2xl border border-white/12 bg-[#131724]/95 px-5 py-3.5 shadow-xl backdrop-blur-md">
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Actividad en curso
                  </span>
                  <h2 className="truncate text-base font-semibold text-white">
                    {activeQuizPublic?.title ?? 'Quiz en vivo'}
                  </h2>
                </div>

                <div
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-lg font-bold ${
                    quizTiming.remainingSeconds <= 10
                      ? 'animate-pulse border-rose-500/50 bg-rose-500/15 text-rose-300'
                      : 'badge-accent'
                  }`}
                >
                  <Clock className="h-4 w-4" />
                  <span>
                    {String(Math.floor(quizTiming.remainingSeconds / 60)).padStart(
                      2,
                      '0'
                    )}
                    :
                    {String(quizTiming.remainingSeconds % 60).padStart(2, '0')}
                  </span>
                </div>
              </div>

              {hasSubmittedActiveQuiz ? (
                <div className="rounded-2xl border border-emerald-500/30 bg-[#121622] p-10 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <h3 className="mt-4 text-xl font-semibold text-white">
                    ¡Respuestas enviadas correctamente!
                  </h3>
                  <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
                    Aguardando al cierre del temporizador o a que el resto de tus compañeros terminen para desplegar los resultados del grupo.
                  </p>
                </div>
              ) : !activeQuizPublic ? (
                <div className="flex flex-col items-center justify-center py-20">
                  <Loader2 className="h-8 w-8 animate-spin text-zinc-400" />
                  <p className="mt-3 text-sm text-zinc-400">
                    Cargando preguntas del quiz...
                  </p>
                </div>
              ) : user.role === 'professor' ? (
                <div className="rounded-2xl border border-white/10 bg-[#121622] p-8 text-center">
                  <p className="text-base font-semibold text-white">
                    Vista previa de estudiante (Modo Profesor)
                  </p>
                  <p className="mt-2 text-sm text-zinc-400">
                    Los estudiantes ven aquí las {activeQuizPublic.questions.length}{' '}
                    preguntas de opción múltiple con el reloj sincronizado.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmitQuizAnswers} className="space-y-5">
                  {activeQuizPublic.questions.map((question, qIdx) => (
                    <div
                      key={question.id}
                      className="rounded-2xl border border-white/10 bg-[#121622] p-5 sm:p-6"
                    >
                      <p className="text-base font-semibold text-white">
                        <span className="mr-2 font-mono text-zinc-400">
                          {qIdx + 1}.
                        </span>
                        {question.prompt}
                      </p>

                      <div className="mt-4 space-y-2.5">
                        {question.options.map((opt, optIdx) => {
                          const isSelected =
                            selectedAnswers[question.id] === opt.id;
                          const letter = String.fromCharCode(65 + optIdx);

                          return (
                            <label
                              key={opt.id}
                              className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition ${
                                isSelected
                                  ? 'card-accent-glow bg-white/[0.06]'
                                  : 'border-white/8 bg-[#0C0E16] hover:border-white/20'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`q-${question.id}`}
                                value={opt.id}
                                checked={isSelected}
                                onChange={() =>
                                  setSelectedAnswers((prev) => ({
                                    ...prev,
                                    [question.id]: opt.id,
                                  }))
                                }
                                className="sr-only"
                              />
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold ${
                                  isSelected
                                    ? 'btn-accent border-transparent'
                                    : 'border-white/20 bg-[#141722] text-zinc-400'
                                }`}
                              >
                                {letter}
                              </span>
                              <span className="text-sm text-zinc-100">
                                {opt.label}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  {submitError && (
                    <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
                      {submitError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      submittingQuiz || quizTiming.remainingSeconds <= 0
                    }
                    className="btn-accent flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-base font-semibold shadow-xl disabled:opacity-50"
                  >
                    {submittingQuiz ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        Enviando respuestas...
                      </>
                    ) : (
                      'Enviar respuestas'
                    )}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* 3. FASE RESULTS: Dashboard Post-Quiz hasta "Seguir con la presentación" */}
          {quizTiming.effectivePhase === 'results' && (
            <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#131724] px-5 py-4">
                <div>
                  <span className="badge-accent rounded-full px-2.5 py-0.5 text-xs font-semibold">
                    Resultados del Quiz
                  </span>
                  <h2 className="mt-1.5 text-xl font-semibold text-white">
                    {activeResultsDashboard?.quiz.title ??
                      activeQuizPublic?.title ??
                      'Actividad completada'}
                  </h2>
                </div>
                <span className="text-xs text-zinc-400">
                  La presentación continuará automáticamente cuando el profesor avance.
                </span>
              </div>

              {activeResultsDashboard ? (
                <QuizResultsDashboard
                  data={activeResultsDashboard}
                  variant="student_live"
                />
              ) : (
                <div className="flex flex-col items-center justify-center py-20">
                  <Loader2 className="h-8 w-8 animate-spin text-zinc-400" />
                  <p className="mt-3 text-sm text-zinc-400">
                    Calculando estadísticas del grupo...
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          MODAL DE CONSULTA DE QUIZ (MODO REPASO O PANTALLA DE ESPERA)
         ==================================================================== */}
      {inspectedQuizId && !liveQuizOverlayVisible && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/12 bg-[#11141F] p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between border-b border-white/8 pb-4">
              <div>
                <span className="badge-accent rounded-full px-2.5 py-0.5 text-xs font-semibold">
                  {inReviewMode ? 'Modo Repaso Académico' : 'Estado de Actividad'}
                </span>
                <h2 className="mt-1.5 text-lg font-semibold text-white">
                  {quizzesMeta.find((q) => q.id === inspectedQuizId)?.title ??
                    'Quiz de la sesión'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedQuizId(null)}
                className="rounded-xl border border-white/10 bg-[#181C29] p-2 text-zinc-300 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {reviewLoading ? (
              <div className="flex flex-col items-center justify-center py-16">
                <Loader2 className="h-7 w-7 animate-spin text-zinc-400" />
                <p className="mt-3 text-sm text-zinc-400">
                  Cargando información del quiz...
                </p>
              </div>
            ) : waitingNotice ? (
              <div className="rounded-2xl border border-white/10 bg-[#0C0E16] p-8 text-center">
                <Clock
                  className="mx-auto h-10 w-10"
                  style={{ color: 'var(--subject-accent)' }}
                />
                <h3 className="mt-4 text-base font-semibold text-white">
                  Actividad en espera del profesor
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
                  {waitingNotice}
                </p>
              </div>
            ) : reviewDashboard ? (
              <QuizResultsDashboard
                data={reviewDashboard}
                variant="student_review"
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
