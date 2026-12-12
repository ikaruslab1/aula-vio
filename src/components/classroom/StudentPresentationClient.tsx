'use client';

import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Hand,
  LayoutGrid,
  ListChecks,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Radio,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { QuestionTypeBadge } from '@/components/quizzes/editors/QuestionTypeSelector';
import {
  isQuestionAnswered,
  QuestionPlayer,
} from '@/components/quizzes/players/QuestionPlayer';
import { QuizResultsDashboard } from '@/components/quizzes/QuizResultsDashboard';
import { SlideCanvasViewer } from '@/components/slides/SlideCanvasViewer';
import Dock, { type DockItemData } from '@/components/ui/Dock';
import { useSessionRealtime } from '@/hooks/useSessionRealtime';
import type { LiveSessionSnapshot } from '@/lib/session-live';
import { getSubjectAccentStyle, normalizeHexColor } from '@/lib/theme';
import {
  formatTimestampTimeMx,
  isSessionInReviewMode,
} from '@/lib/timezone';
import type {
  QuizResultsDashboardData,
  SessionUser,
  StudentQuestionAnswer,
  SubjectRow,
} from '@/types/database';

interface StudentPresentationClientProps {
  user: SessionUser;
  subject: SubjectRow;
  initialSnapshot: LiveSessionSnapshot;
}

type FloatingPanel = 'chat' | 'resources' | 'quizzes' | 'slides' | null;

const DOCK_GLASS_STYLE = {
  '--dock-panel': 'rgba(10, 12, 16, 0.58)',
  '--dock-panel-edge': 'rgba(255, 255, 255, 0.13)',
  '--dock-panel-highlight': 'rgba(255, 255, 255, 0.12)',
  '--dock-panel-shadow':
    '0 22px 48px -16px rgba(0, 0, 0, 0.82), 0 6px 18px -6px rgba(0, 0, 0, 0.5)',
  '--dock-tile':
    'linear-gradient(180deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.04) 100%)',
  '--dock-tile-edge': 'rgba(255, 255, 255, 0.11)',
  '--dock-tile-highlight': 'rgba(255, 255, 255, 0.16)',
  '--dock-tile-shadow': '0 4px 12px -4px rgba(0, 0, 0, 0.65)',
  '--dock-ink': '#f4f4f6',
  '--dock-label': 'rgba(10, 12, 16, 0.84)',
  '--dock-label-ink': '#f4f4f6',
  '--dock-dot': 'var(--subject-accent)',
  '--dock-separator': 'rgba(255, 255, 255, 0.14)',
  '--dock-press': 'brightness(0.8)',
  '--dock-menu': 'rgba(12, 14, 20, 0.8)',
  '--dock-menu-edge': 'rgba(255, 255, 255, 0.14)',
} as CSSProperties;

export function StudentPresentationClient({
  user,
  subject,
  initialSnapshot,
}: StudentPresentationClientProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement | null>(null);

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

  // Estado del HUD glass desplegable y paneles flotantes
  const [menuOpen, setMenuOpen] = useState(false);
  const [hudDimmed, setHudDimmed] = useState(false);
  const [activePanel, setActivePanel] = useState<FloatingPanel>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const hudHoverCountRef = useRef(0);
  const hudDimTimerRef = useRef<number | null>(null);

  // Contador de mensajes no leídos cuando el panel de chat está cerrado
  const [unreadMessages, setUnreadMessages] = useState(0);
  const prevMessageIdsRef = useRef<Set<string>>(
    new Set(initialSnapshot.messages.map((m) => m.id))
  );

  // Chat y manos levantadas
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [handLoading, setHandLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Estado de respuestas del quiz en vivo (polimórfico para los 9 tipos)
  const [selectedAnswers, setSelectedAnswers] = useState<
    Record<string, StudentQuestionAnswer>
  >({});
  const [touchedOrderingIds, setTouchedOrderingIds] = useState<Set<string>>(
    () => new Set()
  );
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
  const normalizedAccent = normalizeHexColor(subject.accent_color);

  // Prefetch de regreso a la materia
  useEffect(() => {
    router.prefetch(`/materias/${subject.id}`);
  }, [router, subject.id]);

  // Seguimiento de pantalla completa del navegador
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () =>
      document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await (rootRef.current ?? document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignorar si el navegador bloquea la solicitud de fullscreen
    }
  }, []);

  // Al iniciar sesión en vivo o cuando el alumno está en modo Sincronizado, seguir al profesor
  useEffect(() => {
    if (session.is_live && isFollowingLive) {
      setLocalSlideIndex(session.current_slide_index || 1);
    }
  }, [session.is_live, session.current_slide_index, isFollowingLive]);

  // Al cambiar el quiz activo, limpiar selección local de respuestas
  useEffect(() => {
    setSelectedAnswers({});
    setTouchedOrderingIds(new Set());
    setSubmitError(null);
    if (session.active_quiz_id) {
      setInspectedQuizId(null);
    }
  }, [session.active_quiz_id]);

  // Contador de mensajes nuevos no leídos mientras el chat está cerrado
  useEffect(() => {
    const seen = prevMessageIdsRef.current;
    let newlyArrived = 0;

    for (const msg of messages) {
      if (!seen.has(msg.id)) {
        seen.add(msg.id);
        if (msg.user_id !== user.id) {
          newlyArrived += 1;
        }
      }
    }

    if (activePanel === 'chat') {
      setUnreadMessages(0);
    } else if (newlyArrived > 0) {
      setUnreadMessages((prev) => prev + newlyArrived);
    }
  }, [messages, activePanel, user.id]);

  // Autoscroll suave del chat al recibir nuevos mensajes o al abrir el panel
  useEffect(() => {
    if (activePanel === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, activePanel]);

  const liveQuizOverlayVisible =
    session.is_live &&
    Boolean(session.active_quiz_id) &&
    quizTiming.effectivePhase !== 'idle';

  const navigateSlideManually = useCallback(
    (targetSlide: number) => {
      const clamped = Math.min(Math.max(1, targetSlide), totalSlides);
      setLocalSlideIndex(clamped);
      if (session.is_live && clamped !== session.current_slide_index) {
        setIsFollowingLive(false);
      } else if (session.is_live && clamped === session.current_slide_index) {
        setIsFollowingLive(true);
      }
    },
    [totalSlides, session.is_live, session.current_slide_index]
  );

  const returnToLiveSync = useCallback(() => {
    setIsFollowingLive(true);
    setLocalSlideIndex(session.current_slide_index || 1);
  }, [session.current_slide_index]);

  const clearHudDimTimer = useCallback(() => {
    if (hudDimTimerRef.current !== null) {
      window.clearTimeout(hudDimTimerRef.current);
      hudDimTimerRef.current = null;
    }
  }, []);

  const scheduleHudDim = useCallback(() => {
    clearHudDimTimer();
    hudDimTimerRef.current = window.setTimeout(() => {
      hudDimTimerRef.current = null;
      if (hudHoverCountRef.current === 0) {
        setHudDimmed(true);
      }
    }, 2000);
  }, [clearHudDimTimer]);

  const handleHudMouseEnter = useCallback(() => {
    hudHoverCountRef.current += 1;
    clearHudDimTimer();
    setHudDimmed(false);
  }, [clearHudDimTimer]);

  const handleHudMouseLeave = useCallback(() => {
    hudHoverCountRef.current = Math.max(0, hudHoverCountRef.current - 1);
    if (hudHoverCountRef.current === 0 && menuOpen) {
      scheduleHudDim();
    }
  }, [menuOpen, scheduleHudDim]);

  // Al desplegar el menú, iniciar temporizador de 2 s para atenuar Dock y tarjeta inferior al 45%
  useEffect(() => {
    clearHudDimTimer();
    hudHoverCountRef.current = 0;

    if (menuOpen) {
      setHudDimmed(false);
      scheduleHudDim();
    } else {
      setHudDimmed(false);
    }

    return clearHudDimTimer;
  }, [menuOpen, clearHudDimTimer, scheduleHudDim]);

  const toggleMenu = useCallback(() => {
    setMenuOpen((prev) => {
      const next = !prev;
      if (!next) {
        setActivePanel(null);
      }
      return next;
    });
  }, []);

  const togglePanel = useCallback((panel: Exclude<FloatingPanel, null>) => {
    setActivePanel((prev) => {
      const next = prev === panel ? null : panel;
      if (next === 'chat') {
        setUnreadMessages(0);
      }
      return next;
    });
  }, []);

  // Soporte para flechas de teclado izquierda / derecha y Escape para cerrar HUD
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (liveQuizOverlayVisible) return;

      if (e.key === 'Escape') {
        if (inspectedQuizId) {
          setInspectedQuizId(null);
        } else if (activePanel) {
          setActivePanel(null);
        } else if (menuOpen) {
          setMenuOpen(false);
        }
        return;
      }

      if (inspectedQuizId) return;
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
  }, [
    localSlideIndex,
    liveQuizOverlayVisible,
    inspectedQuizId,
    activePanel,
    menuOpen,
    navigateSlideManually,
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

  const handleToggleHand = useCallback(async () => {
    if (user.role !== 'student' || handLoading) return;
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
  }, [user.role, user.id, handLoading, ownHandInfo, session.id, setHandRaises]);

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

  const answeredQuestionsCount = useMemo(() => {
    if (!activeQuizPublic) return 0;
    return activeQuizPublic.questions.reduce(
      (count, q) =>
        count +
        (isQuestionAnswered(
          q,
          selectedAnswers[q.id],
          touchedOrderingIds.has(q.id)
        )
          ? 1
          : 0),
      0
    );
  }, [activeQuizPublic, selectedAnswers, touchedOrderingIds]);

  const themeStyle = getSubjectAccentStyle(subject.accent_color);
  const quizzesForCurrentSlide = useMemo(
    () => quizzesMeta.filter((q) => q.after_slide_index === localSlideIndex),
    [quizzesMeta, localSlideIndex]
  );
  const visibleQuizzes = inReviewMode ? quizzesMeta : quizzesForCurrentSlide;

  const hasSubtleNotification =
    unreadMessages > 0 ||
    Boolean(ownHandInfo) ||
    (session.is_live && !isFollowingLive);

  // Configuración de botones del Dock superior
  const dockItems = useMemo<DockItemData[]>(() => {
    const items: DockItemData[] = [
      {
        icon: <ArrowLeft className="h-[1em] w-[1em]" strokeWidth={1.9} />,
        label: `Volver a ${subject.name}`,
        onClick: () => router.push(`/materias/${subject.id}`),
      },
      { separator: true },
      {
        icon: <ChevronLeft className="h-[1em] w-[1em]" strokeWidth={2.1} />,
        label:
          localSlideIndex <= 1
            ? 'Primera diapositiva'
            : `Diapositiva anterior (${localSlideIndex - 1})`,
        className: localSlideIndex <= 1 ? 'opacity-35' : undefined,
        onClick: () => {
          if (localSlideIndex > 1) {
            navigateSlideManually(localSlideIndex - 1);
          }
        },
      },
      {
        icon: (
          <span className="flex flex-col items-center justify-center leading-none">
            <span className="font-mono text-[0.76em] font-bold tracking-tight">
              {localSlideIndex}
            </span>
            <span className="mt-[1px] font-mono text-[0.42em] text-white/55">
              /{totalSlides}
            </span>
          </span>
        ),
        label: `Diapositiva ${localSlideIndex} de ${totalSlides} · Navegación e info`,
        active: activePanel === 'slides',
        onClick: () => togglePanel('slides'),
      },
      {
        icon: <ChevronRight className="h-[1em] w-[1em]" strokeWidth={2.1} />,
        label:
          localSlideIndex >= totalSlides
            ? 'Última diapositiva'
            : `Siguiente diapositiva (${localSlideIndex + 1})`,
        className: localSlideIndex >= totalSlides ? 'opacity-35' : undefined,
        onClick: () => {
          if (localSlideIndex < totalSlides) {
            navigateSlideManually(localSlideIndex + 1);
          }
        },
      },
    ];

    if (session.is_live) {
      items.push({
        icon: (
          <Radio
            className={`h-[1em] w-[1em] ${
              isFollowingLive
                ? 'text-emerald-400'
                : 'animate-pulse text-rose-400'
            }`}
            strokeWidth={1.9}
          />
        ),
        label: isFollowingLive
          ? `En vivo · Sincronizado (Diap. ${session.current_slide_index})`
          : `Volver a en vivo (Diap. ${session.current_slide_index})`,
        active: isFollowingLive,
        badge: !isFollowingLive ? session.current_slide_index : undefined,
        onClick: returnToLiveSync,
      });
    }

    items.push({ separator: true });

    if (user.role === 'student') {
      items.push({
        icon: handLoading ? (
          <Loader2 className="h-[1em] w-[1em] animate-spin" />
        ) : (
          <Hand
            className={`h-[1em] w-[1em] ${ownHandInfo ? 'text-amber-300' : ''}`}
            strokeWidth={1.9}
          />
        ),
        label: ownHandInfo
          ? `Bajar mi mano (Turno #${ownHandInfo.queuePosition})`
          : 'Levantar la mano',
        active: Boolean(ownHandInfo),
        badge: ownHandInfo ? `#${ownHandInfo.queuePosition}` : undefined,
        onClick: () => {
          void handleToggleHand();
        },
      });
    }

    items.push({
      icon: <MessageSquare className="h-[1em] w-[1em]" strokeWidth={1.9} />,
      label: `Chat de clase (${messages.length})`,
      active: activePanel === 'chat',
      badge:
        unreadMessages > 0
          ? unreadMessages > 99
            ? '99+'
            : unreadMessages
          : undefined,
      onClick: () => togglePanel('chat'),
    });

    items.push({
      icon: <BookOpen className="h-[1em] w-[1em]" strokeWidth={1.9} />,
      label:
        resources.length > 0
          ? `Recursos de apoyo (${resources.length})`
          : 'Recursos de apoyo',
      active: activePanel === 'resources',
      badge: resources.length > 0 ? resources.length : undefined,
      onClick: () => togglePanel('resources'),
      menu:
        resources.length > 0
          ? resources.map((resItem) => ({
              label: resItem.title,
              icon: <ExternalLink className="h-3.5 w-3.5" />,
              onClick: () => {
                window.open(resItem.url, '_blank', 'noopener,noreferrer');
              },
            }))
          : undefined,
    });

    if (quizzesMeta.length > 0) {
      items.push({
        icon: <ListChecks className="h-[1em] w-[1em]" strokeWidth={1.9} />,
        label: `Actividades y quizzes (${quizzesMeta.length})`,
        active: activePanel === 'quizzes',
        badge: visibleQuizzes.length > 0 ? visibleQuizzes.length : undefined,
        onClick: () => togglePanel('quizzes'),
      });
    }

    items.push({ separator: true });

    items.push({
      icon: isFullscreen ? (
        <Minimize2 className="h-[1em] w-[1em]" strokeWidth={1.9} />
      ) : (
        <Maximize2 className="h-[1em] w-[1em]" strokeWidth={1.9} />
      ),
      label: isFullscreen
        ? 'Salir de pantalla completa'
        : 'Pantalla completa',
      active: isFullscreen,
      onClick: () => {
        void toggleFullscreen();
      },
    });

    return items;
  }, [
    subject.name,
    subject.id,
    router,
    localSlideIndex,
    totalSlides,
    activePanel,
    session.is_live,
    session.current_slide_index,
    isFollowingLive,
    returnToLiveSync,
    user.role,
    handLoading,
    ownHandInfo,
    handleToggleHand,
    messages.length,
    unreadMessages,
    resources,
    quizzesMeta.length,
    visibleQuizzes.length,
    isFullscreen,
    toggleFullscreen,
    navigateSlideManually,
    togglePanel,
  ]);

  return (
    <div
      ref={rootRef}
      style={themeStyle}
      className="relative h-screen w-screen overflow-hidden bg-[#050609] text-[#F3F4F8]"
    >
      {/* ====================================================================
          PRESENTACIÓN A PANTALLA COMPLETA (100vw × 100vh)
         ==================================================================== */}
      <main className="h-full w-full">
        <SlideCanvasViewer
          pdfUrl={session.pdf_public_url}
          slideIndex={localSlideIndex}
          totalSlides={totalSlides}
          fullBleed
          className="h-full w-full"
        />
      </main>

      {/* ====================================================================
          HUD GLASS FLOTANTE (Oculto durante el Quiz en vivo a pantalla completa)
         ==================================================================== */}
      {!liveQuizOverlayVisible && (
        <>
          {/* Icono fijo en esquina superior derecha con opacidad reducida siempre */}
          <button
            type="button"
            onClick={toggleMenu}
            aria-expanded={menuOpen}
            aria-label={
              menuOpen
                ? 'Ocultar menú de presentación'
                : 'Desplegar menú de presentación'
            }
            title={
              menuOpen
                ? 'Ocultar controles (Esc)'
                : 'Desplegar menú de controles'
            }
            className={`fixed right-4 top-4 z-40 flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl border border-white/15 bg-black/50 text-white backdrop-blur-xl backdrop-saturate-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_28px_-8px_rgba(0,0,0,0.75)] transition-all duration-200 hover:bg-black/65 active:scale-95 ${
              menuOpen
                ? 'opacity-45 hover:opacity-75'
                : 'opacity-35 hover:opacity-70'
            }`}
          >
            {menuOpen ? (
              <X className="h-5 w-5" strokeWidth={2} />
            ) : (
              <LayoutGrid className="h-5 w-5" strokeWidth={1.9} />
            )}

            {/* Indicador discreto cuando el menú está cerrado y hay actividad relevante */}
            {!menuOpen && hasSubtleNotification && (
              <span
                className="pointer-events-none absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-black/60"
                style={{
                  backgroundColor:
                    session.is_live && !isFollowingLive
                      ? '#f43f5e'
                      : ownHandInfo
                        ? '#f59e0b'
                        : normalizedAccent,
                }}
              />
            )}
          </button>

          {/* Dock superior glass desplegable (React Bits <Dock />) */}
          <div
            className={`pointer-events-none fixed inset-x-16 top-0 z-30 h-[116px] transition-[transform,opacity] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              menuOpen
                ? hudDimmed
                  ? 'translate-y-0 opacity-45 duration-500'
                  : 'translate-y-0 opacity-100 duration-200'
                : '-translate-y-24 opacity-0 duration-300'
            }`}
            aria-hidden={!menuOpen}
            inert={!menuOpen || undefined}
          >
            <Dock
              items={dockItems}
              position="top"
              theme="dark"
              baseItemSize={44}
              magnification={62}
              distance={160}
              panelHeight={60}
              gap={8}
              roundness={0.44}
              bounce
              showLabels
              showIndicators
              showBadges
              accentColor={normalizedAccent}
              badgeColor={
                session.is_live && !isFollowingLive
                  ? '#f43f5e'
                  : normalizedAccent
              }
              className={
                menuOpen ? 'pointer-events-auto' : 'pointer-events-none'
              }
              style={DOCK_GLASS_STYLE}
              onMouseEnter={handleHudMouseEnter}
              onMouseLeave={handleHudMouseLeave}
            />
          </div>

          {/* Píldora flotante inferior izquierda de estado de sesión (visible solo con el menú abierto) */}
          {menuOpen && (
            <div
              onMouseEnter={handleHudMouseEnter}
              onMouseLeave={handleHudMouseLeave}
              className={`fixed bottom-4 left-4 z-30 max-w-[calc(100vw-2rem)] transition-opacity ${
                hudDimmed
                  ? 'opacity-45 duration-500'
                  : 'opacity-100 duration-200'
              }`}
            >
              <div className="glass-hud-panel glass-panel-enter flex flex-wrap items-center gap-2.5 rounded-2xl px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: 'var(--subject-accent)' }}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium text-white/60">
                      {subject.name} · Grupo {subject.group_code}
                    </p>
                    <p className="truncate text-xs font-semibold text-white">
                      {session.title}
                    </p>
                  </div>
                </div>

                <span className="h-5 w-px bg-white/12" />

                <span className="rounded-lg border border-white/10 bg-white/[0.06] px-2 py-1 font-mono text-[11px] font-semibold text-white/90">
                  {localSlideIndex} / {totalSlides}
                </span>

                {session.is_live &&
                  (isFollowingLive ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                      <Radio className="h-3 w-3 animate-pulse" />
                      En vivo
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={returnToLiveSync}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/30"
                    >
                      <Radio className="h-3 w-3 animate-pulse" />
                      Volver a en vivo (Diap. {session.current_slide_index})
                    </button>
                  ))}

                {!session.is_live && inReviewMode && (
                  <span className="rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/75">
                    Modo repaso
                  </span>
                )}

                {ownHandInfo && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                    <Hand className="h-3 w-3" />
                    Turno #{ownHandInfo.queuePosition}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
              PANEL FLOTANTE GLASS: CHAT PÚBLICO Y PARTICIPACIÓN
             ================================================================ */}
          {menuOpen && activePanel === 'chat' && (
            <aside className="glass-hud-panel glass-panel-enter fixed bottom-4 right-4 top-[88px] z-30 flex w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-[22px]">
              {/* Cabecera del panel de chat */}
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
                <div className="flex items-center gap-2">
                  <MessageSquare
                    className="h-4 w-4"
                    style={{ color: 'var(--subject-accent)' }}
                  />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-white/90">
                    Chat Público de Clase
                  </h2>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] text-white/70">
                    {messages.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  aria-label="Cerrar chat"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-white/70 transition hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Bloque rápido: Levantar la mano (estudiantes) */}
              {user.role === 'student' && (
                <div className="border-b border-white/10 px-4 py-3">
                  <button
                    type="button"
                    onClick={handleToggleHand}
                    disabled={handLoading}
                    className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      ownHandInfo
                        ? 'border border-amber-400/45 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                        : 'btn-accent'
                    }`}
                  >
                    <Hand className="h-4 w-4" />
                    {ownHandInfo
                      ? `Bajar mi mano (Turno #${ownHandInfo.queuePosition} en cola)`
                      : 'Levantar la mano'}
                  </button>
                  {ownHandInfo && (
                    <p className="mt-1.5 text-center text-[11px] text-amber-200/85">
                      El profesor recibió tu aviso. Estás en la posición{' '}
                      <strong>#{ownHandInfo.queuePosition}</strong>.
                    </p>
                  )}
                </div>
              )}

              {/* Lista de mensajes en vivo */}
              <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
                {messages.length === 0 ? (
                  <div className="py-12 text-center text-xs leading-relaxed text-white/50">
                    Escribe tus dudas o comentarios sobre la clase. Tu nombre
                    completo será visible para el grupo.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isOwn = msg.user_id === user.id;
                    const canDelete = isOwn || user.role === 'professor';

                    return (
                      <div
                        key={msg.id}
                        className={`group rounded-2xl border p-3 backdrop-blur-md ${
                          msg.author_role === 'professor'
                            ? 'border-amber-400/30 bg-amber-500/12'
                            : isOwn
                              ? 'border-white/16 bg-white/[0.10]'
                              : 'border-white/10 bg-white/[0.05]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`truncate text-xs font-semibold ${
                              msg.author_role === 'professor'
                                ? 'text-amber-300'
                                : 'text-white/95'
                            }`}
                          >
                            {msg.author_name}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono text-[10px] text-white/45">
                              {formatTimestampTimeMx(msg.created_at)}
                            </span>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteOwnMessage(msg.id)}
                                title="Eliminar mensaje"
                                className="cursor-pointer rounded-md p-1 text-white/45 transition hover:bg-red-500/20 hover:text-red-300"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-white/85">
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
                className="border-t border-white/10 bg-black/25 p-3"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={600}
                    placeholder="Escribe una pregunta al grupo..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    className="flex-1 rounded-xl border border-white/12 bg-white/[0.07] px-3 py-2 text-xs text-white placeholder-white/40 outline-none transition focus:border-white/30 focus:bg-white/[0.11]"
                  />
                  <button
                    type="submit"
                    disabled={sendingChat || !chatInput.trim()}
                    className="btn-accent flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl disabled:cursor-not-allowed disabled:opacity-40"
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

          {/* ================================================================
              PANEL FLOTANTE GLASS: RECURSOS DE APOYO
             ================================================================ */}
          {menuOpen && activePanel === 'resources' && (
            <aside className="glass-hud-panel glass-panel-enter fixed right-4 top-[88px] z-30 flex max-h-[calc(100vh-7rem)] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-[22px]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
                <div className="flex items-center gap-2">
                  <BookOpen
                    className="h-4 w-4"
                    style={{ color: 'var(--subject-accent)' }}
                  />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-white/90">
                    Recursos de la sesión
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  aria-label="Cerrar recursos"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-white/70 transition hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="overflow-y-auto p-3">
                {resources.length === 0 ? (
                  <p className="px-2 py-8 text-center text-xs text-white/50">
                    No hay recursos externos adjuntos en esta sesión.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {resources.map((resItem) => (
                      <li key={resItem.id}>
                        <a
                          href={resItem.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-white/8 bg-white/[0.05] px-3 py-2.5 text-xs font-medium text-white/90 transition hover:border-white/18 hover:bg-white/[0.11] hover:text-white"
                        >
                          <span className="truncate">{resItem.title}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-white/55" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </aside>
          )}

          {/* ================================================================
              PANEL FLOTANTE GLASS: QUIZZES Y ACTIVIDADES
             ================================================================ */}
          {menuOpen && activePanel === 'quizzes' && (
            <aside className="glass-hud-panel glass-panel-enter fixed right-4 top-[88px] z-30 flex max-h-[calc(100vh-7rem)] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-[22px]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
                <div className="flex items-center gap-2">
                  <ListChecks
                    className="h-4 w-4"
                    style={{ color: 'var(--subject-accent)' }}
                  />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-white/90">
                    Actividades y Quizzes
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  aria-label="Cerrar actividades"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-white/70 transition hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-2 overflow-y-auto p-3.5">
                {quizzesMeta.length === 0 ? (
                  <p className="px-2 py-8 text-center text-xs text-white/50">
                    No hay actividades registradas para esta sesión.
                  </p>
                ) : (
                  <>
                    <p className="px-1 text-[11px] text-white/55">
                      {inReviewMode
                        ? 'Modo repaso activo: selecciona cualquier actividad para consultar tus resultados.'
                        : 'Las actividades se activan automáticamente cuando el profesor las dispara en vivo.'}
                    </p>
                    <div className="space-y-2 pt-1">
                      {quizzesMeta.map((qz) => {
                        const answered = participatedQuizIds.includes(qz.id);
                        const isOnCurrentSlide =
                          qz.after_slide_index === localSlideIndex;

                        return (
                          <button
                            key={qz.id}
                            type="button"
                            onClick={() => handleOpenQuizMarker(qz.id)}
                            className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition ${
                              answered
                                ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-100 hover:bg-emerald-500/20'
                                : isOnCurrentSlide
                                  ? 'badge-accent hover:brightness-110'
                                  : 'border-white/10 bg-white/[0.05] text-white/90 hover:border-white/20 hover:bg-white/[0.10]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold">
                                {qz.title}
                              </p>
                              <p className="mt-0.5 font-mono text-[10px] opacity-70">
                                Después de Diap. {qz.after_slide_index}
                                {isOnCurrentSlide ? ' · Diapositiva actual' : ''}
                              </p>
                            </div>
                            {answered ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                            ) : (
                              <ListChecks className="h-4 w-4 shrink-0 opacity-75" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </aside>
          )}

          {/* ================================================================
              PANEL FLOTANTE GLASS: INFORMACIÓN Y NAVEGACIÓN DE DIAPOSITIVAS
             ================================================================ */}
          {menuOpen && activePanel === 'slides' && (
            <aside className="glass-hud-panel glass-panel-enter fixed left-4 top-[88px] z-30 flex max-h-[calc(100vh-11rem)] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-[22px]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: 'var(--subject-accent)' }}
                  />
                  <h2 className="truncate text-xs font-semibold uppercase tracking-wider text-white/90">
                    Navegación de Diapositivas
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  aria-label="Cerrar navegación"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-white/70 transition hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-4 overflow-y-auto p-4">
                <div>
                  <p className="text-[11px] font-medium text-white/55">
                    {subject.name} · Grupo {subject.group_code}
                  </p>
                  <h3 className="mt-0.5 text-sm font-semibold text-white">
                    {session.title}
                  </h3>
                </div>

                {/* Deslizador de salto rápido */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/65">Diapositiva actual</span>
                    <span className="font-mono font-semibold text-white">
                      {localSlideIndex} / {totalSlides}
                    </span>
                  </div>

                  <input
                    type="range"
                    min={1}
                    max={totalSlides}
                    value={localSlideIndex}
                    onChange={(e) =>
                      navigateSlideManually(Number(e.target.value))
                    }
                    style={{ accentColor: normalizedAccent }}
                    className="mt-3 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15"
                    aria-label="Seleccionar número de diapositiva"
                  />

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigateSlideManually(localSlideIndex - 1)}
                      disabled={localSlideIndex <= 1}
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs font-medium text-white/90 transition hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSlideManually(localSlideIndex + 1)}
                      disabled={localSlideIndex >= totalSlides}
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs font-medium text-white/90 transition hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      Siguiente
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {session.is_live && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                    {isFollowingLive ? (
                      <div className="flex items-center gap-2 text-xs text-emerald-300">
                        <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse" />
                        <span>
                          Sincronizado con el profesor (Diap.{' '}
                          {session.current_slide_index})
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={returnToLiveSync}
                        className="btn-accent flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold"
                      >
                        <Radio className="h-3.5 w-3.5" />
                        Volver a sesión en vivo (Diap.{' '}
                        {session.current_slide_index})
                      </button>
                    )}
                  </div>
                )}

                <p className="text-center text-[11px] text-white/45">
                  Usa las flechas <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/80">←</kbd>{' '}
                  <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/80">→</kbd>{' '}
                  para navegar o{' '}
                  <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/80">Esc</kbd>{' '}
                  para ocultar el menú.
                </p>
              </div>
            </aside>
          )}
        </>
      )}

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
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Actividad en curso
                    </span>
                    {activeQuizPublic &&
                      user.role === 'student' &&
                      !hasSubmittedActiveQuiz && (
                        <span className="rounded-md bg-white/8 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-200">
                          {answeredQuestionsCount} /{' '}
                          {activeQuizPublic.questions.length} respondidas
                        </span>
                      )}
                  </div>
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
                    Aguardando al cierre del temporizador o a que el resto de
                    tus compañeros terminen para desplegar los resultados del
                    grupo.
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
                    Los estudiantes responden aquí las{' '}
                    {activeQuizPublic.questions.length} preguntas interactivas
                    con el reloj sincronizado.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                    {Array.from(
                      new Set(
                        activeQuizPublic.questions.map((q) => q.question_type)
                      )
                    ).map((t) => (
                      <QuestionTypeBadge key={t} type={t} />
                    ))}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitQuizAnswers} className="space-y-5">
                  {activeQuizPublic.questions.map((question, qIdx) => (
                    <div
                      key={question.id}
                      className="rounded-2xl border border-white/10 bg-[#121622] p-5 sm:p-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-base font-semibold text-white">
                          <span className="mr-2 font-mono text-zinc-400">
                            {qIdx + 1}.
                          </span>
                          {question.prompt}
                        </p>
                        <QuestionTypeBadge
                          type={question.question_type}
                          compact
                        />
                      </div>

                      <div className="mt-4">
                        <QuestionPlayer
                          question={question}
                          studentId={user.id}
                          answer={selectedAnswers[question.id]}
                          orderingTouched={touchedOrderingIds.has(question.id)}
                          onOrderingTouched={() =>
                            setTouchedOrderingIds((prev) => {
                              if (prev.has(question.id)) return prev;
                              const next = new Set(prev);
                              next.add(question.id);
                              return next;
                            })
                          }
                          onChange={(nextAns) =>
                            setSelectedAnswers((prev) => ({
                              ...prev,
                              [question.id]: nextAns,
                            }))
                          }
                          disabled={
                            submittingQuiz || quizTiming.remainingSeconds <= 0
                          }
                        />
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
                  La presentación continuará automáticamente cuando el profesor
                  avance.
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <div className="glass-hud-panel glass-panel-enter max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-[24px] p-6">
            <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <span className="badge-accent rounded-full px-2.5 py-0.5 text-xs font-semibold">
                  {inReviewMode
                    ? 'Modo Repaso Académico'
                    : 'Estado de Actividad'}
                </span>
                <h2 className="mt-1.5 text-lg font-semibold text-white">
                  {quizzesMeta.find((q) => q.id === inspectedQuizId)?.title ??
                    'Quiz de la sesión'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedQuizId(null)}
                className="cursor-pointer rounded-xl border border-white/12 bg-white/[0.06] p-2 text-white/75 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {reviewLoading ? (
              <div className="flex flex-col items-center justify-center py-16">
                <Loader2 className="h-7 w-7 animate-spin text-white/60" />
                <p className="mt-3 text-sm text-white/65">
                  Cargando información del quiz...
                </p>
              </div>
            ) : waitingNotice ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-8 text-center">
                <Clock
                  className="mx-auto h-10 w-10"
                  style={{ color: 'var(--subject-accent)' }}
                />
                <h3 className="mt-4 text-base font-semibold text-white">
                  Actividad en espera del profesor
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-white/65">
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
