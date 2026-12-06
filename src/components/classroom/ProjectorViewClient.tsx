'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Loader2,
  Maximize2,
  Minimize2,
  Radio,
  Users,
} from 'lucide-react';
import { QuizResultsDashboard } from '@/components/quizzes/QuizResultsDashboard';
import { SlideCanvasViewer } from '@/components/slides/SlideCanvasViewer';
import { useSessionRealtime } from '@/hooks/useSessionRealtime';
import type { LiveSessionSnapshot } from '@/lib/session-live';
import { getSubjectAccentStyle } from '@/lib/theme';
import type { SessionUser, SubjectRow } from '@/types/database';

interface ProjectorViewClientProps {
  user: SessionUser;
  subject: SubjectRow;
  initialSnapshot: LiveSessionSnapshot;
}

export function ProjectorViewClient({
  user,
  subject,
  initialSnapshot,
}: ProjectorViewClientProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const {
    session,
    activeQuizPublic,
    submittedCount,
    activeResultsDashboard,
    connectedStudents,
    quizTiming,
  } = useSessionRealtime({
    initialSnapshot,
    user,
    trackAsStudentPresence: false,
  });

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await (rootRef.current ?? document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignorar si el navegador restringe fullscreen
    }
  }

  const totalSlides = Math.max(1, session.total_slides || 1);
  const currentSlide = Math.min(
    Math.max(1, session.current_slide_index || 1),
    totalSlides
  );

  const expectedParticipants = Math.max(
    connectedStudents.length,
    submittedCount
  );
  const progressPercent =
    expectedParticipants > 0
      ? Math.min(100, Math.round((submittedCount / expectedParticipants) * 100))
      : 0;

  const themeStyle = getSubjectAccentStyle(subject.accent_color);

  const showQuizLayer =
    session.is_live &&
    Boolean(session.active_quiz_id) &&
    quizTiming.effectivePhase !== 'idle';

  return (
    <div
      ref={rootRef}
      style={themeStyle}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#06070B] text-white select-none"
    >
      {/* Controles flotantes ultradiscretos de proyector (sin chat ni administración) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between px-5 py-3.5">
        <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-white/10 bg-[#0D1018]/80 px-3.5 py-1.5 text-xs backdrop-blur-md">
          {session.is_live ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              En vivo
            </span>
          ) : (
            <span className="text-zinc-400">En espera</span>
          )}
          <span className="h-3.5 w-px bg-white/12" />
          <span className="inline-flex items-center gap-1.5 font-mono text-zinc-200">
            <Users className="h-3.5 w-3.5 text-zinc-400" />
            {connectedStudents.length} conectados
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <span className="rounded-full border border-white/10 bg-[#0D1018]/80 px-3 py-1.5 font-mono text-xs text-zinc-300 backdrop-blur-md">
            {currentSlide} / {totalSlides}
          </span>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={
              isFullscreen
                ? 'Salir de pantalla completa'
                : 'Pantalla completa para proyector'
            }
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-[#0D1018]/80 text-zinc-300 backdrop-blur-md transition hover:bg-white/15 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* ESTADO 1: Diapositiva actual ocupando prácticamente el 100% de la pantalla */}
      {!showQuizLayer && (
        <div className="h-full w-full p-2 sm:p-3">
          <SlideCanvasViewer
            pdfUrl={session.pdf_public_url}
            slideIndex={currentSlide}
            totalSlides={totalSlides}
            className="h-full w-full"
          />
        </div>
      )}

      {/* ESTADOS 2, 3 y 4: Quiz sincronizado en proyector */}
      {showQuizLayer && (
        <div className="flex h-full w-full flex-col overflow-y-auto px-6 pb-10 pt-16 sm:px-12">
          {/* ESTADO 2: Cuenta regresiva gigante 3, 2, 1 */}
          {quizTiming.effectivePhase === 'countdown' && (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <span className="badge-accent rounded-full px-5 py-1.5 text-sm font-semibold uppercase tracking-widest">
                Atención en sus pantallas
              </span>
              <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                {activeQuizPublic?.title ?? 'Quiz en Vivo'}
              </h1>
              <div
                key={quizTiming.countdownNumber}
                style={{ color: 'var(--subject-accent)' }}
                className="mt-8 font-mono text-[10rem] leading-none font-extrabold sm:text-[14rem]"
              >
                {quizTiming.countdownNumber}
              </div>
            </div>
          )}

          {/* ESTADO 3: Quiz en curso (`active`) — Reloj gigante + X / Y respuestas recibidas (SIN preguntas ni respuestas) */}
          {quizTiming.effectivePhase === 'active' && (
            <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center text-center">
              <span className="badge-accent rounded-full px-5 py-1.5 text-sm font-semibold uppercase tracking-widest">
                Responde desde tu computadora
              </span>
              <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                {activeQuizPublic?.title ?? 'Actividad en curso'}
              </h1>

              {/* Reloj temporizador gigante */}
              <div
                className={`mt-10 flex items-center gap-4 rounded-3xl border px-10 py-6 font-mono text-7xl font-bold tracking-wider sm:text-8xl ${
                  quizTiming.remainingSeconds <= 10
                    ? 'animate-pulse border-rose-500/50 bg-rose-500/15 text-rose-300'
                    : 'card-accent-glow bg-[#101420] text-white'
                }`}
              >
                <Clock
                  className="h-12 w-12 sm:h-16 sm:w-16"
                  style={{
                    color:
                      quizTiming.remainingSeconds <= 10
                        ? undefined
                        : 'var(--subject-accent)',
                  }}
                />
                <span>
                  {String(
                    Math.floor(quizTiming.remainingSeconds / 60)
                  ).padStart(2, '0')}
                  :
                  {String(quizTiming.remainingSeconds % 60).padStart(2, '0')}
                </span>
              </div>

              {/* Barra de progreso en vivo X / Y respuestas recibidas */}
              <div className="mt-12 w-full max-w-2xl rounded-2xl border border-white/10 bg-[#101420] p-6">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-zinc-400">
                    Progreso de entregas en el aula
                  </span>
                  <span className="font-mono text-2xl font-bold text-white">
                    {submittedCount} / {expectedParticipants}{' '}
                    <span className="text-sm font-normal text-zinc-400">
                      respuestas recibidas
                    </span>
                  </span>
                </div>

                <div className="mt-4 h-4 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    style={{
                      width: `${progressPercent}%`,
                      backgroundColor: 'var(--subject-accent)',
                    }}
                    className="h-full rounded-full transition-all duration-300"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ESTADO 4: Dashboard de resultados grupal (`results`) */}
          {quizTiming.effectivePhase === 'results' && (
            <div className="py-4">
              <div className="mx-auto mb-6 flex max-w-6xl items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <span className="badge-accent rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider">
                    Resultados Grupales en Vivo
                  </span>
                  <h1 className="mt-2 text-3xl font-semibold text-white">
                    {activeResultsDashboard?.quiz.title ??
                      activeQuizPublic?.title ??
                      'Resultados de la actividad'}
                  </h1>
                </div>
              </div>

              {activeResultsDashboard ? (
                <QuizResultsDashboard
                  data={activeResultsDashboard}
                  variant="projector"
                />
              ) : (
                <div className="flex flex-col items-center justify-center py-24">
                  <Loader2 className="h-10 w-10 animate-spin text-zinc-400" />
                  <p className="mt-4 text-base text-zinc-400">
                    Procesando resultados grupales...
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
