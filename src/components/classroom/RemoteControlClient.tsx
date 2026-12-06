'use client';

import Link from 'next/link';
import { useCallback, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Hand,
  Loader2,
  MessageSquare,
  Play,
  Power,
  Presentation,
  Radio,
  Send,
  StopCircle,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { QuizResultsDashboard } from '@/components/quizzes/QuizResultsDashboard';
import { SlideThumbnail } from '@/components/slides/SlideThumbnail';
import { useSessionRealtime } from '@/hooks/useSessionRealtime';
import type { LiveSessionSnapshot } from '@/lib/session-live';
import { getSubjectAccentStyle } from '@/lib/theme';
import { formatTimestampTimeMx } from '@/lib/timezone';
import type {
  HandRaiseWithStudent,
  QuizPublic,
  SessionMessageWithAuthor,
  SessionRow,
  SessionUser,
  SubjectRow,
} from '@/types/database';

interface RemoteControlClientProps {
  user: SessionUser;
  subject: SubjectRow;
  initialSnapshot: LiveSessionSnapshot;
}

type ControlTab = 'slides' | 'hands' | 'chat';

export function RemoteControlClient({
  user,
  subject,
  initialSnapshot,
}: RemoteControlClientProps) {
  const [activeTab, setActiveTab] = useState<ControlTab>('slides');
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [handAlertToast, setHandAlertToast] =
    useState<HandRaiseWithStudent | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);

  // Respuesta rápida docente en chat
  const [chatReply, setChatReply] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const handleHandRaisedAlert = useCallback((hand: HandRaiseWithStudent) => {
    setHandAlertToast(hand);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([130, 60, 130]);
      } catch {
        // Ignorar si el SO bloquea vibración
      }
    }
  }, []);

  const handleIncomingChat = useCallback(
    (msg: SessionMessageWithAuthor) => {
      if (msg.user_id !== user.id) {
        setUnreadChatCount((prev) =>
          activeTab === 'chat' ? 0 : prev + 1
        );
      }
    },
    [activeTab, user.id]
  );

  const {
    session,
    setSession,
    quizzesMeta,
    activeQuizPublic,
    setActiveQuizPublic,
    submittedCount,
    setSubmittedCount,
    activeResultsDashboard,
    messages,
    setMessages,
    handRaises,
    setHandRaises,
    connectedStudents,
    quizTiming,
  } = useSessionRealtime({
    initialSnapshot,
    user,
    trackAsStudentPresence: false,
    onHandRaisedAlert: handleHandRaisedAlert,
    onIncomingChatMessage: handleIncomingChat,
  });

  const totalSlides = Math.max(1, session.total_slides || 1);
  const currentSlide = Math.min(
    Math.max(1, session.current_slide_index || 1),
    totalSlides
  );

  const quizzesAtCurrentSlide = quizzesMeta.filter(
    (q) => q.after_slide_index === currentSlide
  );

  async function sendControlCommand(
    actionKey: string,
    payload: Record<string, unknown>
  ) {
    setBusyAction(actionKey);
    setControlError(null);

    try {
      const res = await fetch(
        `/api/profesor/sessions/${session.id}/live-control`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setControlError(data.error || 'No se pudo ejecutar la acción.');
        return;
      }

      if (data.session) {
        setSession(data.session as SessionRow);
      }
      if (data.active_quiz_public !== undefined) {
        setActiveQuizPublic(data.active_quiz_public as QuizPublic | null);
      }
      if (payload.action === 'trigger_quiz') {
        setSubmittedCount(0);
      }
    } catch {
      setControlError('Error de red al comunicarse con el servidor.');
    } finally {
      setBusyAction(null);
    }
  }

  function handleToggleLive() {
    if (session.is_live) {
      const confirmEnd = window.confirm(
        '¿Finalizar la sesión en vivo ahora? Los estudiantes pasarán a modo repaso.'
      );
      if (!confirmEnd) return;
      void sendControlCommand('end_live', { action: 'end_live' });
    } else {
      void sendControlCommand('start_live', { action: 'start_live' });
    }
  }

  function handleChangeSlide(nextSlide: number) {
    const clamped = Math.min(Math.max(1, nextSlide), totalSlides);
    if (clamped === currentSlide) return;
    // Actualización optimista inmediata en el control remoto
    setSession((prev) => ({ ...prev, current_slide_index: clamped }));
    void sendControlCommand('set_slide', {
      action: 'set_slide',
      slideIndex: clamped,
    });
  }

  function handleTriggerQuiz(quizId: string, wasTriggered: boolean) {
    let resetSubmissions = false;
    if (wasTriggered) {
      resetSubmissions = window.confirm(
        'Este quiz ya fue disparado antes. ¿Deseas limpiar las entregas previas para volver a aplicarlo desde cero?'
      );
    }
    void sendControlCommand(`trigger:${quizId}`, {
      action: 'trigger_quiz',
      quizId,
      resetSubmissions,
    });
  }

  async function handleResolveHand(handId: string) {
    setHandRaises((prev) => prev.filter((h) => h.id !== handId));
    if (handAlertToast?.id === handId) {
      setHandAlertToast(null);
    }

    try {
      await fetch(`/api/sessions/${session.id}/hands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resolve',
          handRaiseId: handId,
        }),
      });
    } catch {
      // Silenciar fallo transitorio
    }
  }

  async function handleDeleteChatMessage(messageId: string) {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
    try {
      await fetch(`/api/sessions/${session.id}/messages/${messageId}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignorar fallo
    }
  }

  async function handleSendProfessorChat(e: FormEvent) {
    e.preventDefault();
    const clean = chatReply.trim();
    if (!clean || sendingReply) return;

    setSendingReply(true);
    try {
      const res = await fetch(`/api/sessions/${session.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: clean }),
      });
      const data = await res.json();
      if (res.ok && data.message) {
        setChatReply('');
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id)
            ? prev
            : [...prev, data.message]
        );
      }
    } finally {
      setSendingReply(false);
    }
  }

  const expectedParticipants = Math.max(
    connectedStudents.length,
    submittedCount
  );
  const themeStyle = getSubjectAccentStyle(subject.accent_color);
  const hasActiveQuizFlow =
    session.is_live &&
    Boolean(session.active_quiz_id) &&
    quizTiming.effectivePhase !== 'idle';

  return (
    <div
      style={themeStyle}
      className="mx-auto flex min-h-dvh max-w-xl flex-col bg-[#090A0F] pb-24 text-white"
    >
      {/* Cabecera fija Mobile-First */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0D1018]/95 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <Link
            href={`/materias/${subject.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 active:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Salir
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#151926] px-3 py-1 font-mono text-xs text-zinc-200">
            <Users
              className="h-3.5 w-3.5"
              style={{ color: 'var(--subject-accent)' }}
            />
            {connectedStudents.length} conectados
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-medium text-zinc-400">
              {subject.name} · Gpo {subject.group_code}
            </p>
            <h1 className="truncate text-base font-semibold text-white">
              {session.title}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleToggleLive}
            disabled={
              busyAction === 'start_live' || busyAction === 'end_live'
            }
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition active:scale-97 disabled:opacity-50 ${
              session.is_live
                ? 'border border-rose-500/45 bg-rose-500/18 text-rose-200'
                : 'btn-accent'
            }`}
          >
            {busyAction === 'start_live' || busyAction === 'end_live' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : session.is_live ? (
              <Power className="h-4 w-4" />
            ) : (
              <Radio className="h-4 w-4" />
            )}
            <span>
              {session.is_live
                ? 'Finalizar sesión en vivo'
                : 'Iniciar sesión en vivo'}
            </span>
          </button>
        </div>
      </header>

      {/* Banner / Toast destacado de Mano Levantada */}
      {handAlertToast && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-2xl border border-amber-400/50 bg-amber-500/18 px-4 py-3 shadow-lg">
          <button
            type="button"
            onClick={() => {
              setActiveTab('hands');
              setHandAlertToast(null);
            }}
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-zinc-950">
              <Hand className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Mano levantada en el aula
              </p>
              <p className="truncate text-sm font-semibold text-white">
                {handAlertToast.student_name}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setHandAlertToast(null)}
            className="rounded-lg p-1.5 text-amber-200/80 active:bg-white/10"
            aria-label="Cerrar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {controlError && (
        <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/12 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{controlError}</span>
        </div>
      )}

      {/* Contenido de la pestaña activa */}
      <main className="flex-1 px-4 pt-4">
        {activeTab === 'slides' && (
          <div className="space-y-4">
            {/* Si hay un Quiz en curso o mostrando resultados */}
            {hasActiveQuizFlow ? (
              <div className="space-y-4 rounded-2xl border border-white/12 bg-[#121622] p-4">
                {quizTiming.effectivePhase === 'countdown' && (
                  <div className="py-6 text-center">
                    <span className="badge-accent rounded-full px-3 py-1 text-xs font-semibold uppercase">
                      Lanzando Quiz
                    </span>
                    <p
                      style={{ color: 'var(--subject-accent)' }}
                      className="mt-4 font-mono text-6xl font-extrabold"
                    >
                      {quizTiming.countdownNumber}
                    </p>
                    <p className="mt-2 text-xs text-zinc-400">
                      Sincronizando pantallas de estudiantes y proyector...
                    </p>
                  </div>
                )}

                {quizTiming.effectivePhase === 'active' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                          Quiz Activo
                        </span>
                        <h2 className="text-base font-semibold text-white">
                          {activeQuizPublic?.title ?? 'Recibiendo respuestas'}
                        </h2>
                      </div>
                      <span className="badge-accent flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-lg font-bold">
                        <Clock className="h-4 w-4" />
                        {String(
                          Math.floor(quizTiming.remainingSeconds / 60)
                        ).padStart(2, '0')}
                        :
                        {String(quizTiming.remainingSeconds % 60).padStart(
                          2,
                          '0'
                        )}
                      </span>
                    </div>

                    <div className="rounded-xl border border-white/8 bg-[#0C0E16] p-4 text-center">
                      <p className="font-mono text-2xl font-bold text-white">
                        {submittedCount} / {expectedParticipants}
                      </p>
                      <p className="text-xs text-zinc-400">
                        respuestas recibidas en tiempo real
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void sendControlCommand('finish_quiz_now', {
                          action: 'finish_quiz_now',
                          quizId: session.active_quiz_id,
                        })
                      }
                      disabled={busyAction === 'finish_quiz_now'}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/15 py-3.5 text-sm font-semibold text-amber-200 active:scale-98 disabled:opacity-50"
                    >
                      <StopCircle className="h-4 w-4" />
                      Finalizar quiz ahora
                    </button>
                  </div>
                )}

                {quizTiming.effectivePhase === 'results' && (
                  <div className="space-y-4">
                    {/* Botón grande principal "Seguir con la presentación" */}
                    <button
                      type="button"
                      onClick={() =>
                        void sendControlCommand('continue_presentation', {
                          action: 'continue_presentation',
                        })
                      }
                      disabled={busyAction === 'continue_presentation'}
                      className="btn-accent flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-base font-bold shadow-xl active:scale-98 disabled:opacity-50"
                    >
                      {busyAction === 'continue_presentation' ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <>
                          <Play className="h-5 w-5" />
                          Seguir con la presentación
                          <ArrowRight className="h-5 w-5" />
                        </>
                      )}
                    </button>

                    {activeResultsDashboard ? (
                      <QuizResultsDashboard
                        data={activeResultsDashboard}
                        variant="control_compact"
                      />
                    ) : (
                      <div className="py-8 text-center text-xs text-zinc-400">
                        Cargando resumen de resultados...
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* Controles principales de diapositivas y disparador de quiz */
              <>
                {/* Miniatura e indicador de diapositiva actual + selector rápido */}
                <div className="rounded-2xl border border-white/10 bg-[#121520] p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-white">
                      Diapositiva {currentSlide} de {totalSlides}
                    </span>

                    <select
                      value={currentSlide}
                      onChange={(e) =>
                        handleChangeSlide(Number(e.target.value))
                      }
                      aria-label="Saltar a diapositiva"
                      className="rounded-xl border border-white/12 bg-[#0B0D14] px-3 py-1.5 font-mono text-xs text-zinc-200 outline-none"
                    >
                      {Array.from({ length: totalSlides }, (_, i) => i + 1).map(
                        (num) => {
                          const hasQ = quizzesMeta.some(
                            (q) => q.after_slide_index === num
                          );
                          return (
                            <option key={num} value={num}>
                              Ir a diap. {num} {hasQ ? '★ Quiz' : ''}
                            </option>
                          );
                        }
                      )}
                    </select>
                  </div>

                  <SlideThumbnail
                    pdfUrl={session.pdf_public_url}
                    pageNumber={currentSlide}
                    width={460}
                  />

                  {/* Botones grandes Anterior y Siguiente pensados para una sola mano */}
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleChangeSlide(currentSlide - 1)}
                      disabled={currentSlide <= 1}
                      className="flex h-15 items-center justify-center gap-2 rounded-2xl border border-white/12 bg-[#181C2B] text-base font-semibold text-white transition active:scale-97 disabled:opacity-35"
                    >
                      <ChevronLeft className="h-5 w-5" />
                      Anterior
                    </button>

                    <button
                      type="button"
                      onClick={() => handleChangeSlide(currentSlide + 1)}
                      disabled={currentSlide >= totalSlides}
                      className="btn-accent flex h-15 items-center justify-center gap-2 rounded-2xl text-base font-semibold shadow-lg active:scale-97 disabled:opacity-35"
                    >
                      Siguiente
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                {/* Tarjeta destacada de Disparador de Quiz cuando la diapositiva actual tiene quiz */}
                {quizzesAtCurrentSlide.map((qz) => (
                  <div
                    key={qz.id}
                    className="card-accent-glow rounded-2xl border bg-[#141826] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="badge-accent inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                          <Zap className="h-3 w-3" />
                          Quiz listo después de esta diapositiva
                        </span>
                        <h3 className="mt-2 text-base font-semibold text-white">
                          {qz.title}
                        </h3>
                        <p className="mt-1 font-mono text-xs text-zinc-400">
                          {qz.questions_count}{' '}
                          {qz.questions_count === 1 ? 'pregunta' : 'preguntas'}{' '}
                          · Tiempo límite: {qz.time_limit_seconds}s
                        </p>
                      </div>
                    </div>

                    {!session.is_live && (
                      <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                        Activa primero &ldquo;Iniciar sesión en vivo&rdquo; arriba para poder disparar el quiz.
                      </p>
                    )}

                    <button
                      type="button"
                      disabled={
                        !session.is_live || busyAction === `trigger:${qz.id}`
                      }
                      onClick={() =>
                        handleTriggerQuiz(qz.id, qz.was_triggered)
                      }
                      className="btn-accent mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold tracking-wide shadow-xl active:scale-98 disabled:opacity-40"
                    >
                      {busyAction === `trigger:${qz.id}` ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <>
                          <Zap className="h-5 w-5" />
                          Dispara
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* PESTAÑA 2: Cola FIFO de Manos Levantadas */}
        {activeTab === 'hands' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Cola de participación (orden de llegada)
              </h2>
              <span className="font-mono text-xs text-zinc-400">
                {handRaises.length} en espera
              </span>
            </div>

            {handRaises.length === 0 ? (
              <div className="rounded-2xl border border-white/8 bg-[#121520] px-5 py-14 text-center">
                <Hand className="mx-auto h-9 w-9 text-zinc-600" />
                <p className="mt-3 text-sm font-medium text-zinc-300">
                  Ningún estudiante tiene la mano levantada
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Recibirás una alerta inmediata en pantalla cuando alguien solicite la palabra.
                </p>
              </div>
            ) : (
              handRaises.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#121520] p-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="badge-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-bold">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {item.student_name}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-400">
                        Gpo {item.group_code} ·{' '}
                        {formatTimestampTimeMx(item.raised_at)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleResolveHand(item.id)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 active:scale-96"
                  >
                    <Check className="h-4 w-4" />
                    Atendida
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* PESTAÑA 3: Chat en Vivo y Moderación */}
        {activeTab === 'chat' && (
          <div className="flex flex-col space-y-3">
            <form onSubmit={handleSendProfessorChat} className="flex gap-2">
              <input
                type="text"
                maxLength={600}
                placeholder="Enviar nota al chat del grupo..."
                value={chatReply}
                onChange={(e) => setChatReply(e.target.value)}
                className="flex-1 rounded-xl border border-white/12 bg-[#121520] px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none"
              />
              <button
                type="submit"
                disabled={sendingReply || !chatReply.trim()}
                className="btn-accent flex h-11 w-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-40"
                aria-label="Enviar mensaje"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>

            {messages.length === 0 ? (
              <div className="rounded-2xl border border-white/8 bg-[#121520] px-5 py-14 text-center">
                <MessageSquare className="mx-auto h-9 w-9 text-zinc-600" />
                <p className="mt-3 text-sm font-medium text-zinc-300">
                  Aún no hay preguntas en el chat
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {[...messages].reverse().map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-2xl border border-white/10 bg-[#121520] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-xs font-semibold ${
                          msg.author_role === 'professor'
                            ? 'text-amber-300'
                            : 'text-white'
                        }`}
                      >
                        {msg.author_name}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[11px] text-zinc-500">
                          {formatTimestampTimeMx(msg.created_at)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteChatMessage(msg.id)}
                          className="rounded-lg border border-white/8 bg-[#1A1E2C] p-1.5 text-zinc-400 active:bg-red-500/20 active:text-red-300"
                          aria-label="Eliminar pregunta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-zinc-200">
                      {msg.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Navegación inferior fija de 3 pestañas (operación con una sola mano) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0D1018]/95 backdrop-blur-lg">
        <div className="mx-auto grid max-w-xl grid-cols-3 px-2 py-2">
          <button
            type="button"
            onClick={() => setActiveTab('slides')}
            className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium transition ${
              activeTab === 'slides'
                ? 'bg-white/10 text-white'
                : 'text-zinc-400'
            }`}
          >
            <Presentation
              className="h-5 w-5"
              style={
                activeTab === 'slides'
                  ? { color: 'var(--subject-accent)' }
                  : undefined
              }
            />
            <span>Presentación</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('hands');
              setHandAlertToast(null);
            }}
            className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium transition ${
              activeTab === 'hands' ? 'bg-white/10 text-white' : 'text-zinc-400'
            }`}
          >
            <div className="relative">
              <Hand
                className="h-5 w-5"
                style={
                  activeTab === 'hands'
                    ? { color: 'var(--subject-accent)' }
                    : undefined
                }
              />
              {handRaises.length > 0 && (
                <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-bold text-zinc-950">
                  {handRaises.length}
                </span>
              )}
            </div>
            <span>Manos</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('chat');
              setUnreadChatCount(0);
            }}
            className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium transition ${
              activeTab === 'chat' ? 'bg-white/10 text-white' : 'text-zinc-400'
            }`}
          >
            <div className="relative">
              <MessageSquare
                className="h-5 w-5"
                style={
                  activeTab === 'chat'
                    ? { color: 'var(--subject-accent)' }
                    : undefined
                }
              />
              {unreadChatCount > 0 && (
                <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-500 px-1 font-mono text-[10px] font-bold text-white">
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </div>
            <span>Chat</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
