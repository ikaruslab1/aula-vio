'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LiveSessionSnapshot } from '@/lib/session-live';
import { getBrowserSupabaseClient } from '@/lib/supabase/client';
import {
  formatFullName,
  type ChatBroadcastPayload,
  type HandRaiseBroadcastPayload,
  type HandRaiseWithStudent,
  type PresenceParticipant,
  type QuizPublic,
  type QuizResultsDashboardData,
  type QuizSubmissionBroadcastPayload,
  type SessionMessageWithAuthor,
  type SessionRow,
  type SessionStateBroadcastPayload,
  type SessionUser,
} from '@/types/database';

interface UseSessionRealtimeOptions {
  initialSnapshot: LiveSessionSnapshot;
  user: SessionUser;
  trackAsStudentPresence?: boolean; // true en vista de estudiante real; false en proyector/control/vista previa profesor
  onHandRaisedAlert?: (handRaise: HandRaiseWithStudent) => void;
  onIncomingChatMessage?: (message: SessionMessageWithAuthor) => void;
}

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

  // Estado Presence: participantes conectados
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
  const reconcileLockRef = useRef<string | null>(null);

  const updateClockFromServerIso = useCallback((serverNowIso?: string) => {
    if (!serverNowIso) return;
    const srvMs = Date.parse(serverNowIso);
    if (!Number.isNaN(srvMs)) {
      setClockOffsetMs(srvMs - Date.now());
    }
  }, []);

  /**
   * Hidrata el estado real completo desde PostgreSQL (recarga, reconexión o cambio de fase a results).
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

  // Cuando la sesión entra en `results`, cargar inmediatamente el dashboard post-quiz
  useEffect(() => {
    if (session.quiz_phase === 'results' && session.active_quiz_id) {
      void fetchActiveResults(session.active_quiz_id);
    } else if (session.quiz_phase === 'idle' || !session.active_quiz_id) {
      setActiveResultsDashboard(null);
    }
  }, [session.quiz_phase, session.active_quiz_id, fetchActiveResults]);

  // Suscripción unificada a Supabase Realtime (`session:{sessionId}`)
  useEffect(() => {
    const sessionId = initialSnapshot.session.id;
    let hadDisconnected = false;
    let channel: ReturnType<
      ReturnType<typeof getBrowserSupabaseClient>['channel']
    > | null = null;

    try {
      const supabase = getBrowserSupabaseClient();
      channel = supabase.channel(`session:${sessionId}`, {
        config: {
          presence: {
            key: `${user.id}:${Math.random().toString(36).slice(2, 7)}`,
            enabled: true,
          },
          broadcast: {
            self: false,
          },
        },
      });

      const syncPresenceState = () => {
        if (!channel) return;
        const rawState = channel.presenceState<PresenceParticipant>();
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
      };

      channel
        .on('presence', { event: 'sync' }, syncPresenceState)
        .on('presence', { event: 'join' }, syncPresenceState)
        .on('presence', { event: 'leave' }, syncPresenceState)
        // Broadcast de estado principal de la sesión (baja latencia)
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
                q.id === data.active_quiz_id ? { ...q, was_triggered: true } : q
              )
            );
          }
        })
        // Broadcast de conteo de envíos en vivo
        .on('broadcast', { event: 'quiz_submission_count' }, ({ payload }) => {
          const data = payload as QuizSubmissionBroadcastPayload;
          updateClockFromServerIso(data.server_now);
          setSubmittedCount(data.submitted_count);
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
        // Postgres Changes como respaldo autoritativo persistente
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'sessions',
            filter: `id=eq.${sessionId}`,
          },
          (payload) => {
            const nextRow = payload.new as SessionRow;
            const changedQuiz =
              nextRow.active_quiz_id &&
              nextRow.active_quiz_id !== lastActiveQuizIdRef.current;

            setSession(nextRow);
            if (changedQuiz) {
              lastActiveQuizIdRef.current = nextRow.active_quiz_id;
              void refreshSnapshot();
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'hand_raises',
            filter: `session_id=eq.${sessionId}`,
          },
          (payload) => {
            if (payload.eventType === 'UPDATE') {
              const updated = payload.new as { id: string; status: string };
              if (updated.status !== 'raised') {
                setHandRaises((prev) =>
                  prev.filter((h) => h.id !== updated.id)
                );
              }
            } else if (payload.eventType === 'INSERT') {
              // Si no llegó por broadcast aún, hidratar nombres completos desde servidor
              void refreshSnapshot();
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'session_messages',
            filter: `session_id=eq.${sessionId}`,
          },
          (payload) => {
            const updated = payload.new as { id: string; is_deleted: boolean };
            if (updated.is_deleted) {
              setMessages((prev) => prev.filter((m) => m.id !== updated.id));
            }
          }
        )
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            setRealtimeConnected(true);

            // Registrar presencia activa si es alumno real (o docente como rol 'professor')
            if (channel) {
              await channel.track({
                userId: user.id,
                accountNumber: user.account_number,
                fullName: formatFullName(user),
                groupCode: user.group_code,
                role: trackAsStudentPresence ? 'student' : 'professor',
                joinedAt: new Date().toISOString(),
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
            setRealtimeConnected(false);
          }
        });
    } catch {
      setRealtimeConnected(false);
    }

    const handleOnline = () => {
      void refreshSnapshot();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshSnapshot();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (channel) {
        const supabase = getBrowserSupabaseClient();
        void supabase.removeChannel(channel);
      }
    };
  }, [
    initialSnapshot.session.id,
    refreshSnapshot,
    trackAsStudentPresence,
    updateClockFromServerIso,
    user,
  ]);

  // Reloj de alta frecuencia (200ms) activo únicamente durante countdown o active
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
    }, 200);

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

  // Reconciliación automática cuando expira el reloj o cuando todos los alumnos conectados entregaron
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

    const shouldFlipCountdownToActive =
      session.quiz_phase === 'countdown' &&
      startedMs !== null &&
      syncedNowMs >= startedMs + 150 &&
      (endsMs === null || syncedNowMs < endsMs);

    const shouldFlipToResultsByTime =
      (session.quiz_phase === 'countdown' || session.quiz_phase === 'active') &&
      endsMs !== null &&
      syncedNowMs >= endsMs + 150;

    const shouldFlipToResultsByAllSubmitted =
      user.role === 'professor' &&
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
    user.role,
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
