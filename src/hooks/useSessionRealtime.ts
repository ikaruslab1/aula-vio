'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { LiveSessionSnapshot } from '@/lib/session-live';
import {
  getBrowserSupabaseClient,
  releaseRealtimeChannels,
} from '@/lib/supabase/client';
import type {
  ChatBroadcastPayload,
  HandRaiseBroadcastPayload,
  HandRaiseWithStudent,
  PresenceParticipant,
  QuizPublic,
  QuizResultsDashboardData,
  QuizSubmissionBroadcastPayload,
  SessionMessageWithAuthor,
  SessionRow,
  SessionStateBroadcastPayload,
  SessionUser,
} from '@/types/database';

interface UseSessionRealtimeOptions {
  initialSnapshot: LiveSessionSnapshot;
  user: SessionUser;
  trackAsStudentPresence?: boolean; // true en vista de estudiante real; false en proyector/control/vista previa profesor
  onHandRaisedAlert?: (handRaise: HandRaiseWithStudent) => void;
  onIncomingChatMessage?: (message: SessionMessageWithAuthor) => void;
}

const STUDENT_HIDDEN_DISCONNECT_MS = 60_000;

export function useSessionRealtime({
  initialSnapshot,
  user,
  trackAsStudentPresence = user.role === 'student',
  onHandRaisedAlert,
  onIncomingChatMessage,
}: UseSessionRealtimeOptions) {
  const [session, setSession] = useState<SessionRow>(initialSnapshot.session);
  const [resources, setResources] = useState(initialSnapshot.resources);
  const [quizzesMeta, setQuizzesMeta] = useState(initialSnapshot.quizzes_meta);
  const [activeQuizPublic, setActiveQuizPublic] = useState<QuizPublic | null>(
    initialSnapshot.active_quiz_public
  );
  const [hasSubmittedActiveQuiz, setHasSubmittedActiveQuiz] = useState<boolean>(
    initialSnapshot.has_submitted_active_quiz
  );
  const [submittedCount, setSubmittedCount] = useState<number>(
    initialSnapshot.submitted_count
  );
  const [activeResultsDashboard, setActiveResultsDashboard] =
    useState<QuizResultsDashboardData | null>(
      initialSnapshot.active_results_dashboard
    );
  const [messages, setMessages] = useState<SessionMessageWithAuthor[]>(
    initialSnapshot.messages
  );
  const [handRaises, setHandRaises] = useState<HandRaiseWithStudent[]>(
    initialSnapshot.hand_raises
  );
  const [participatedQuizIds, setParticipatedQuizIds] = useState<string[]>(
    initialSnapshot.participated_quiz_ids
  );

  // Desfase de reloj servidor - cliente en milisegundos
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(() => {
    const srv = Date.parse(initialSnapshot.server_now);
    return Number.isNaN(srv) ? 0 : srv - Date.now();
  });

  // Reloj reactivo durante countdown / active
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());

  // Estado Presence: participantes conectados (solo procesado por vistas docentes)
  const [connectedStudents, setConnectedStudents] = useState<
    PresenceParticipant[]
  >([]);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);

  const onHandRaisedRef = useRef(onHandRaisedAlert);
  onHandRaisedRef.current = onHandRaisedAlert;

  const onChatRef = useRef(onIncomingChatMessage);
  onChatRef.current = onIncomingChatMessage;

  const lastActiveQuizIdRef = useRef<string | null>(
    initialSnapshot.session.active_quiz_id
  );
  const lastFetchedResultsQuizIdRef = useRef<string | null>(
    initialSnapshot.active_results_dashboard?.quiz.id ?? null
  );
  const lastVisibilityRefreshRef = useRef<number>(Date.now());
  const realtimeConnectedRef = useRef<boolean>(false);
  const reconcileLockRef = useRef<string | null>(null);
  const isActiveQuizPhaseRef = useRef<boolean>(false);
  isActiveQuizPhaseRef.current =
    session.quiz_phase === 'countdown' || session.quiz_phase === 'active';

  // Retraso aleatorio estable por alumno para evitar estampida de llamadas a /reconcile
  const studentReconcileJitterRef = useRef<number>(
    1800 + Math.floor(Math.random() * 2400)
  );

  // En modo repaso definitivo (`has_ended && !is_live`), un estudiante no necesita abrir WebSocket
  const shouldConnectRealtime =
    user.role === 'professor' || !(session.has_ended && !session.is_live);

  const updateClockFromServerIso = useCallback((serverNowIso?: string) => {
    if (!serverNowIso) return;
    const srvMs = Date.parse(serverNowIso);
    if (!Number.isNaN(srvMs)) {
      setClockOffsetMs(srvMs - Date.now());
    }
  }, []);

  /**
   * Hidrata el estado real completo desde PostgreSQL (reconexión o cambio estructural).
   */
  const refreshSnapshot = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/sessions/${initialSnapshot.session.id}/live-snapshot`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const snap = (await res.json()) as LiveSessionSnapshot;

      updateClockFromServerIso(snap.server_now);
      setSession(snap.session);
      setResources(snap.resources);
      setQuizzesMeta(snap.quizzes_meta);
      setActiveQuizPublic(snap.active_quiz_public);
      setHasSubmittedActiveQuiz(snap.has_submitted_active_quiz);
      setSubmittedCount(snap.submitted_count);
      setActiveResultsDashboard(snap.active_results_dashboard);
      setMessages(snap.messages);
      setHandRaises(snap.hand_raises);
      setParticipatedQuizIds(snap.participated_quiz_ids);
      lastActiveQuizIdRef.current = snap.session.active_quiz_id;
      lastFetchedResultsQuizIdRef.current =
        snap.active_results_dashboard?.quiz.id ?? null;
    } catch {
      // Silenciar fallo transitorio de red
    }
  }, [initialSnapshot.session.id, updateClockFromServerIso]);

  /**
   * Carga bajo demanda el dashboard completo de resultados para un quiz.
   */
  const fetchActiveResults = useCallback(
    async (quizId: string) => {
      try {
        const res = await fetch(
          `/api/sessions/${initialSnapshot.session.id}/quizzes/${quizId}/results`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          dashboard: QuizResultsDashboardData;
        };
        setActiveResultsDashboard(data.dashboard);
      } catch {
        // Ignorar fallo transitorio
      }
    },
    [initialSnapshot.session.id]
  );

  // Cuando la sesión entra en `results`, cargar el dashboard post-quiz solo si no viene ya hidratado
  useEffect(() => {
    if (session.quiz_phase === 'results' && session.active_quiz_id) {
      if (lastFetchedResultsQuizIdRef.current === session.active_quiz_id) {
        return;
      }
      lastFetchedResultsQuizIdRef.current = session.active_quiz_id;
      void fetchActiveResults(session.active_quiz_id);
    } else if (session.quiz_phase === 'idle' || !session.active_quiz_id) {
      lastFetchedResultsQuizIdRef.current = null;
      setActiveResultsDashboard(null);
    }
  }, [session.quiz_phase, session.active_quiz_id, fetchActiveResults]);

  // Suscripción optimizada 100% Broadcast + Presence mínimo (sin postgres_changes ni WAL/RLS)
  const userId = user.id;
  const isProfessorRole = user.role === 'professor';

  useEffect(() => {
    if (!shouldConnectRealtime) {
      realtimeConnectedRef.current = false;
      setRealtimeConnected(false);
      return;
    }

    const sessionId = initialSnapshot.session.id;
    let disposed = false;
    let hadDisconnected = false;
    let hibernated = false;
    let hideTimer: number | null = null;
    let presenceRaf: number | null = null;
    let mainChannel: RealtimeChannel | null = null;
    let staffChannel: RealtimeChannel | null = null;

    const teardownChannels = async () => {
      if (presenceRaf !== null) {
        cancelAnimationFrame(presenceRaf);
        presenceRaf = null;
      }
      const toRelease = [mainChannel, staffChannel];
      mainChannel = null;
      staffChannel = null;
      realtimeConnectedRef.current = false;
      setRealtimeConnected(false);
      await releaseRealtimeChannels(toRelease);
    };

    const connectChannels = () => {
      if (disposed || mainChannel) return;

      try {
        const supabase = getBrowserSupabaseClient();
        const needsPresenceRead = isProfessorRole && !trackAsStudentPresence;

        const channel = supabase.channel(`session:${sessionId}`, {
          config: {
            presence: {
              // Clave determinista por usuario para deduplicar múltiples pestañas automáticamente
              key: userId,
            },
            broadcast: {
              self: false,
            },
          },
        });
        mainChannel = channel;

        if (needsPresenceRead) {
          const schedulePresenceSync = () => {
            if (presenceRaf !== null || disposed) return;
            presenceRaf = requestAnimationFrame(() => {
              presenceRaf = null;
              if (!mainChannel || disposed) return;
              const rawState = mainChannel.presenceState<PresenceParticipant>();
              const uniqueStudents = new Map<string, PresenceParticipant>();

              for (const entries of Object.values(rawState)) {
                for (const entry of entries) {
                  if (entry && entry.role === 'student' && entry.userId) {
                    if (!uniqueStudents.has(entry.userId)) {
                      uniqueStudents.set(entry.userId, entry);
                    }
                  }
                }
              }

              setConnectedStudents(Array.from(uniqueStudents.values()));
            });
          };

          channel
            .on('presence', { event: 'sync' }, schedulePresenceSync)
            .on('presence', { event: 'join' }, schedulePresenceSync)
            .on('presence', { event: 'leave' }, schedulePresenceSync);
        }

        channel
          // Broadcast de estado principal de la sesión (baja latencia, 0 carga SQL/WAL)
          .on('broadcast', { event: 'session_state' }, ({ payload }) => {
            const data = payload as SessionStateBroadcastPayload & {
              active_quiz_public?: QuizPublic | null;
            };
            updateClockFromServerIso(data.server_now);

            const isNewQuizTriggered =
              data.active_quiz_id &&
              data.active_quiz_id !== lastActiveQuizIdRef.current;

            if (isNewQuizTriggered) {
              lastActiveQuizIdRef.current = data.active_quiz_id;
              setHasSubmittedActiveQuiz(false);
              setSubmittedCount(0);
              setActiveResultsDashboard(null);
              if (data.active_quiz_public) {
                setActiveQuizPublic(data.active_quiz_public);
              } else {
                void refreshSnapshot();
              }
            } else if (!data.active_quiz_id) {
              lastActiveQuizIdRef.current = null;
              setActiveQuizPublic(null);
              setActiveResultsDashboard(null);
            }

            setSession((prev) => ({
              ...prev,
              is_live: data.is_live,
              has_ended: data.has_ended,
              current_slide_index: data.current_slide_index,
              active_quiz_id: data.active_quiz_id,
              quiz_phase: data.quiz_phase,
              quiz_started_at: data.quiz_started_at,
              quiz_ends_at: data.quiz_ends_at,
            }));

            if (data.active_quiz_id) {
              setQuizzesMeta((prev) =>
                prev.map((q) =>
                  q.id === data.active_quiz_id
                    ? { ...q, was_triggered: true }
                    : q
                )
              );
            }
          })
          // Broadcast de chat en vivo
          .on('broadcast', { event: 'chat_event' }, ({ payload }) => {
            const data = payload as ChatBroadcastPayload;
            updateClockFromServerIso(data.server_now);

            if (data.action === 'created') {
              setMessages((prev) => {
                if (prev.some((m) => m.id === data.message.id)) return prev;
                return [...prev, data.message];
              });
              onChatRef.current?.(data.message);
            } else if (data.action === 'deleted') {
              setMessages((prev) =>
                prev.filter((m) => m.id !== data.message.id)
              );
            }
          })
          // Broadcast de manos levantadas (FIFO)
          .on('broadcast', { event: 'hand_event' }, ({ payload }) => {
            const data = payload as HandRaiseBroadcastPayload;
            updateClockFromServerIso(data.server_now);

            if (data.action === 'raised') {
              setHandRaises((prev) => {
                if (prev.some((h) => h.id === data.hand_raise.id)) return prev;
                const next = [...prev, data.hand_raise];
                return next.sort((a, b) =>
                  a.raised_at.localeCompare(b.raised_at)
                );
              });
              onHandRaisedRef.current?.(data.hand_raise);
            } else {
              setHandRaises((prev) =>
                prev.filter((h) => h.id !== data.hand_raise.id)
              );
            }
          })
          .on('broadcast', { event: 'pdf_resynced' }, () => {
            void refreshSnapshot();
          })
          .on('broadcast', { event: 'quizzes_changed' }, () => {
            void refreshSnapshot();
          })
          .subscribe(async (status) => {
            if (disposed) return;

            if (status === 'SUBSCRIBED') {
              realtimeConnectedRef.current = true;
              setRealtimeConnected(true);

              // Solo los estudiantes reales publican presencia (con payload mínimo de 2 campos)
              if (trackAsStudentPresence && mainChannel) {
                await mainChannel.track({
                  userId,
                  role: 'student',
                } satisfies PresenceParticipant);
              }

              if (hadDisconnected) {
                hadDisconnected = false;
                void refreshSnapshot();
              }
            } else if (
              status === 'CHANNEL_ERROR' ||
              status === 'TIMED_OUT' ||
              status === 'CLOSED'
            ) {
              hadDisconnected = true;
              realtimeConnectedRef.current = false;
              setRealtimeConnected(false);
            }
          });

        // Canal docente dedicado (multiplexado en el mismo WebSocket): evita enviar conteos O(N²) a alumnos
        if (isProfessorRole) {
          staffChannel = supabase
            .channel(`session:${sessionId}:staff`, {
              config: { broadcast: { self: false } },
            })
            .on(
              'broadcast',
              { event: 'quiz_submission_count' },
              ({ payload }) => {
                const data = payload as QuizSubmissionBroadcastPayload;
                updateClockFromServerIso(data.server_now);
                setSubmittedCount(data.submitted_count);
              }
            )
            .subscribe();
        }
      } catch {
        realtimeConnectedRef.current = false;
        setRealtimeConnected(false);
      }
    };

    connectChannels();

    const handleOnline = () => {
      lastVisibilityRefreshRef.current = Date.now();
      if (hibernated) {
        hibernated = false;
        connectChannels();
      }
      void refreshSnapshot();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // Hibernar WebSocket de estudiantes si dejan la pestaña inactiva > 60s fuera de un quiz activo
        if (trackAsStudentPresence && hideTimer === null) {
          hideTimer = window.setTimeout(() => {
            hideTimer = null;
            if (
              document.visibilityState === 'hidden' &&
              !isActiveQuizPhaseRef.current
            ) {
              hibernated = true;
              void teardownChannels();
            }
          }, STUDENT_HIDDEN_DISCONNECT_MS);
        }
        return;
      }

      // Al volver a la pestaña visible
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }

      if (hibernated) {
        hibernated = false;
        lastVisibilityRefreshRef.current = Date.now();
        connectChannels();
        void refreshSnapshot();
        return;
      }

      const now = Date.now();
      if (
        !realtimeConnectedRef.current ||
        now - lastVisibilityRefreshRef.current > 20_000
      ) {
        lastVisibilityRefreshRef.current = now;
        void refreshSnapshot();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      disposed = true;
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
      }
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void teardownChannels();
    };
  }, [
    initialSnapshot.session.id,
    isProfessorRole,
    refreshSnapshot,
    shouldConnectRealtime,
    trackAsStudentPresence,
    updateClockFromServerIso,
    userId,
  ]);

  // Reloj de alta frecuencia (250ms) activo únicamente durante countdown o active
  useEffect(() => {
    if (
      session.quiz_phase !== 'countdown' &&
      session.quiz_phase !== 'active'
    ) {
      return;
    }

    setNowTickMs(Date.now());
    const interval = window.setInterval(() => {
      setNowTickMs(Date.now());
    }, 250);

    return () => window.clearInterval(interval);
  }, [session.quiz_phase, session.active_quiz_id]);

  const syncedNowMs = nowTickMs + clockOffsetMs;

  const quizTiming = useMemo(() => {
    const startedMs = session.quiz_started_at
      ? Date.parse(session.quiz_started_at)
      : null;
    const endsMs = session.quiz_ends_at ? Date.parse(session.quiz_ends_at) : null;

    if (!session.active_quiz_id) {
      return {
        effectivePhase: 'idle' as const,
        countdownNumber: 0,
        remainingSeconds: 0,
      };
    }

    if (session.quiz_phase === 'results') {
      return {
        effectivePhase: 'results' as const,
        countdownNumber: 0,
        remainingSeconds: 0,
      };
    }

    if (startedMs !== null && !Number.isNaN(startedMs) && syncedNowMs < startedMs) {
      const remCountdown = Math.min(
        3,
        Math.max(1, Math.ceil((startedMs - syncedNowMs) / 1000))
      );
      return {
        effectivePhase: 'countdown' as const,
        countdownNumber: remCountdown,
        remainingSeconds:
          endsMs !== null && !Number.isNaN(endsMs)
            ? Math.max(0, Math.ceil((endsMs - startedMs) / 1000))
            : 0,
      };
    }

    if (endsMs !== null && !Number.isNaN(endsMs)) {
      const remActive = Math.max(0, Math.ceil((endsMs - syncedNowMs) / 1000));
      return {
        effectivePhase: remActive > 0 ? ('active' as const) : ('results' as const),
        countdownNumber: 0,
        remainingSeconds: remActive,
      };
    }

    return {
      effectivePhase: session.quiz_phase,
      countdownNumber: 0,
      remainingSeconds: 0,
    };
  }, [
    session.active_quiz_id,
    session.quiz_phase,
    session.quiz_started_at,
    session.quiz_ends_at,
    syncedNowMs,
  ]);

  // Reconciliación automática: profesor inmediato (+150ms); alumnos con respaldo diferido y jitter
  useEffect(() => {
    const activeQuizId = session.active_quiz_id;
    if (!activeQuizId) {
      reconcileLockRef.current = null;
      return;
    }

    const startedMs = session.quiz_started_at
      ? Date.parse(session.quiz_started_at)
      : null;
    const endsMs = session.quiz_ends_at ? Date.parse(session.quiz_ends_at) : null;
    const reconcileDelayMs = isProfessorRole
      ? 150
      : studentReconcileJitterRef.current;

    const shouldFlipCountdownToActive =
      session.quiz_phase === 'countdown' &&
      startedMs !== null &&
      syncedNowMs >= startedMs + reconcileDelayMs &&
      (endsMs === null || syncedNowMs < endsMs);

    const shouldFlipToResultsByTime =
      (session.quiz_phase === 'countdown' || session.quiz_phase === 'active') &&
      endsMs !== null &&
      syncedNowMs >= endsMs + reconcileDelayMs;

    const shouldFlipToResultsByAllSubmitted =
      isProfessorRole &&
      (session.quiz_phase === 'countdown' || session.quiz_phase === 'active') &&
      connectedStudents.length > 0 &&
      submittedCount >= connectedStudents.length;

    if (
      !shouldFlipCountdownToActive &&
      !shouldFlipToResultsByTime &&
      !shouldFlipToResultsByAllSubmitted
    ) {
      return;
    }

    const lockKey = `${activeQuizId}:${
      shouldFlipToResultsByTime || shouldFlipToResultsByAllSubmitted
        ? 'to_results'
        : 'to_active'
    }`;
    if (reconcileLockRef.current === lockKey) {
      return;
    }
    reconcileLockRef.current = lockKey;

    void (async () => {
      try {
        const res = await fetch(
          `/api/sessions/${session.id}/quizzes/${activeQuizId}/reconcile`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              connectedStudentsCount: connectedStudents.length,
            }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            session: SessionRow;
            server_now: string;
          };
          updateClockFromServerIso(data.server_now);
          setSession(data.session);
        }
      } catch {
        reconcileLockRef.current = null;
      }
    })();
  }, [
    session.id,
    session.active_quiz_id,
    session.quiz_phase,
    session.quiz_started_at,
    session.quiz_ends_at,
    syncedNowMs,
    isProfessorRole,
    connectedStudents.length,
    submittedCount,
    updateClockFromServerIso,
  ]);

  return {
    session,
    setSession,
    resources,
    quizzesMeta,
    activeQuizPublic,
    setActiveQuizPublic,
    hasSubmittedActiveQuiz,
    setHasSubmittedActiveQuiz,
    submittedCount,
    setSubmittedCount,
    activeResultsDashboard,
    messages,
    setMessages,
    handRaises,
    setHandRaises,
    participatedQuizIds,
    setParticipatedQuizIds,
    connectedStudents,
    realtimeConnected,
    quizTiming,
    refreshSnapshot,
  };
}
