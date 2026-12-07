'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  ImageIcon,
  Layers,
  Link2,
  ListChecks,
  Loader2,
  LogOut,
  MonitorPlay,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { ShiroLogo } from '@/components/brand/ShiroLogo';
import {
  DashboardBranchedNav,
  type NavSubjectSummary,
} from '@/components/navigation/DashboardBranchedNav';
import { useAuthTransition } from '@/components/transitions/AuthTransitionProvider';
import TiltedCard, { TiltedCardLayer } from '@/components/ui/TiltedCard';
import { getSemesterMeta } from '@/lib/subjects';
import { getSubjectAccentStyle } from '@/lib/theme';
import {
  formatSessionDateLong,
  formatShortTime,
  getMexicoDateISO,
  isSessionInReviewMode,
  isSessionTodayInMexico,
} from '@/lib/timezone';
import {
  formatFullName,
  type SessionResourceRow,
  type SessionRow,
  type SessionUser,
  type SubjectRow,
} from '@/types/database';

export interface SessionCardItem extends SessionRow {
  resources: SessionResourceRow[];
  quizzes_count: number;
}

interface SubjectSessionsClientProps {
  user: SessionUser;
  subject: SubjectRow;
  allSubjects: NavSubjectSummary[];
  initialSessions: SessionCardItem[];
}

interface EditableResourceItem {
  title: string;
  url: string;
}

export function SubjectSessionsClient({
  user,
  subject,
  allSubjects,
  initialSessions,
}: SubjectSessionsClientProps) {
  const router = useRouter();
  const { navigateWithTransition } = useAuthTransition();
  const isProfessor = user.role === 'professor';
  const [sessions, setSessions] = useState<SessionCardItem[]>(initialSessions);
  const [loggingOut, setLoggingOut] = useState(false);

  // Modal crear/editar sesión
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<SessionCardItem | null>(
    null
  );
  const [title, setTitle] = useState('');
  const [sessionDate, setSessionDate] = useState(getMexicoDateISO());
  const [startTime, setStartTime] = useState(
    formatShortTime(subject.start_time)
  );
  const [endTime, setEndTime] = useState(formatShortTime(subject.end_time));
  const [backgroundImageUrl, setBackgroundImageUrl] = useState('');
  const [googleSlidesUrl, setGoogleSlidesUrl] = useState('');
  const [resources, setResources] = useState<EditableResourceItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Estado de resincronización PDF
  const [resyncingId, setResyncingId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const hasWatchableSession = useMemo(
    () =>
      sessions.some(
        (s) => s.is_live || isSessionTodayInMexico(s.session_date)
      ),
    [sessions]
  );

  // Suscripción ligera por Broadcast (sin postgres_changes ni WAL/RLS) solo si hay clase hoy o en vivo
  useEffect(() => {
    if (!hasWatchableSession && !isProfessor) {
      return;
    }

    let active = true;
    let cleanup: (() => Promise<void>) | null = null;
    let hideTimer: number | null = null;

    const connect = async () => {
      if (!active || cleanup) return;
      try {
        const { getBrowserSupabaseClient, releaseRealtimeChannels } =
          await import('@/lib/supabase/client');
        if (!active) return;

        const supabase = getBrowserSupabaseClient();
        const channel = supabase
          .channel(`subject:${subject.id}`, {
            config: { broadcast: { self: false } },
          })
          .on('broadcast', { event: 'session_live_status' }, ({ payload }) => {
            const data = payload as {
              session_id?: string;
              is_live?: boolean;
              has_ended?: boolean;
            };
            if (!data.session_id) return;
            setSessions((prev) =>
              prev.map((item) =>
                item.id === data.session_id
                  ? {
                      ...item,
                      is_live: data.is_live ?? item.is_live,
                      has_ended: data.has_ended ?? item.has_ended,
                    }
                  : item
              )
            );
          })
          .subscribe();

        cleanup = async () => {
          await releaseRealtimeChannels([channel]);
        };
      } catch {
        // Ignorar si las llaves aún no están configuradas localmente
      }
    };

    const disconnect = () => {
      const fn = cleanup;
      cleanup = null;
      if (fn) void fn();
    };

    void connect();

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (hideTimer === null) {
          hideTimer = window.setTimeout(() => {
            hideTimer = null;
            if (document.visibilityState === 'hidden') {
              disconnect();
            }
          }, 30_000);
        }
      } else {
        if (hideTimer !== null) {
          window.clearTimeout(hideTimer);
          hideTimer = null;
        }
        void connect();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      disconnect();
    };
  }, [subject.id, hasWatchableSession, isProfessor]);

  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => {
      const dateCmp = a.session_date.localeCompare(b.session_date);
      if (dateCmp !== 0) return dateCmp;
      return a.start_time.localeCompare(b.start_time);
    });
  }, [sessions]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      navigateWithTransition('/');
    } catch {
      window.location.href = '/api/auth/logout';
    }
  }

  function openCreateModal() {
    setEditingSession(null);
    setTitle('');
    setSessionDate(getMexicoDateISO());
    setStartTime(formatShortTime(subject.start_time));
    setEndTime(formatShortTime(subject.end_time));
    setBackgroundImageUrl('');
    setGoogleSlidesUrl('');
    setResources([]);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(sess: SessionCardItem) {
    setEditingSession(sess);
    setTitle(sess.title);
    setSessionDate(sess.session_date.slice(0, 10));
    setStartTime(formatShortTime(sess.start_time));
    setEndTime(formatShortTime(sess.end_time));
    setBackgroundImageUrl(sess.background_image_url ?? '');
    setGoogleSlidesUrl(sess.google_slides_url ?? '');
    setResources(
      sess.resources.map((r) => ({
        title: r.title,
        url: r.url,
      }))
    );
    setFormError(null);
    setModalOpen(true);
  }

  function addResourceField() {
    setResources((prev) => [...prev, { title: '', url: '' }]);
  }

  function updateResourceField(
    index: number,
    field: 'title' | 'url',
    value: string
  ) {
    setResources((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      )
    );
  }

  function removeResourceField(index: number) {
    setResources((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSaveSession(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    // Validación anticipada en cliente contra enlaces /d/e/2PACX-.../pub
    const trimmedSlides = googleSlidesUrl.trim();
    if (
      trimmedSlides &&
      (/\/presentation\/d\/e\//i.test(trimmedSlides) ||
        /\/pub(?:html)?(?:\?|$)/i.test(trimmedSlides))
    ) {
      setFormError(
        'Pegaste un enlace de "Publicar en la web" (/d/e/2PACX-.../pub). Usa el enlace estándar del botón "Compartir" con permiso de lectura (formato https://docs.google.com/presentation/d/{ID}/edit).'
      );
      return;
    }

    setSaving(true);
    try {
      const endpoint = editingSession
        ? `/api/profesor/sessions/${editingSession.id}`
        : '/api/profesor/sessions';
      const method = editingSession ? 'PATCH' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject_id: subject.id,
          title,
          session_date: sessionDate,
          start_time: startTime,
          end_time: endTime,
          background_image_url: backgroundImageUrl.trim() || null,
          google_slides_url: trimmedSlides,
          resources: resources.filter(
            (r) => r.title.trim() !== '' && r.url.trim() !== ''
          ),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'No se pudo guardar la sesión.');
        return;
      }

      const savedSession = data.session as SessionRow;
      const savedResources = (data.resources ?? []) as SessionResourceRow[];

      if (editingSession) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === savedSession.id
              ? {
                  ...savedSession,
                  resources: savedResources,
                  quizzes_count: s.quizzes_count,
                }
              : s
          )
        );
      } else {
        setSessions((prev) => [
          ...prev,
          {
            ...savedSession,
            resources: savedResources,
            quizzes_count: 0,
          },
        ]);
      }

      setModalOpen(false);
      setFeedbackBanner(
        savedSession.total_slides > 0
          ? `Sesión guardada con ${savedSession.total_slides} diapositivas listas en Supabase Storage.`
          : 'Sesión guardada correctamente.'
      );
      setTimeout(() => setFeedbackBanner(null), 4500);
    } catch {
      setFormError('Error de red al guardar la sesión.');
    } finally {
      setSaving(false);
    }
  }

  async function handleResyncPdf(sess: SessionCardItem, customUrl?: string) {
    setResyncingId(sess.id);
    setFormError(null);

    try {
      const res = await fetch(`/api/profesor/sessions/${sess.id}/resync-pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          customUrl ? { google_slides_url: customUrl } : {}
        ),
      });

      const data = await res.json();
      if (!res.ok) {
        if (modalOpen) {
          setFormError(data.error || 'Error resincronizando el PDF.');
        } else {
          window.alert(data.error || 'Error resincronizando el PDF.');
        }
        return;
      }

      const updated = data.session as SessionRow;
      setSessions((prev) =>
        prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s))
      );
      if (editingSession?.id === updated.id) {
        setEditingSession((prev) => (prev ? { ...prev, ...updated } : null));
      }

      setFeedbackBanner(
        `PDF resincronizado correctamente (${updated.total_slides} diapositivas).`
      );
      setTimeout(() => setFeedbackBanner(null), 4500);
    } catch {
      if (modalOpen) {
        setFormError('Error de conexión al resincronizar el PDF.');
      }
    } finally {
      setResyncingId(null);
    }
  }

  async function handleDeleteSession(sess: SessionCardItem) {
    const ok = window.confirm(
      `¿Eliminar la sesión "${sess.title}"? Se borrarán su PDF en Storage, sus quizzes y participaciones.`
    );
    if (!ok) return;

    try {
      const res = await fetch(`/api/profesor/sessions/${sess.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== sess.id));
      }
    } catch {
      // Ignorar fallo de red
    }
  }

  const subjectThemeStyle = getSubjectAccentStyle(subject.accent_color);
  const semesterMeta = getSemesterMeta(subject.semester);

  return (
    <div
      style={subjectThemeStyle}
      className="grid min-h-screen w-full grid-cols-1 bg-white text-black lg:h-screen lg:grid-cols-6 lg:overflow-hidden"
    >
      {/* ====================================================================
          SECCIÓN IZQUIERDA (2 de 6 espacios en escritorio)
         ==================================================================== */}
      <aside className="flex flex-col justify-between border-b border-neutral-200 bg-white px-6 py-7 sm:px-10 lg:col-span-2 lg:h-full lg:border-b-0 lg:border-r lg:border-neutral-200 lg:px-10 lg:py-9 xl:px-12 xl:py-10">
        {/* Parte superior: Marca + Navegación */}
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <Link
              href="/materias"
              className="group inline-flex items-center gap-3 text-black transition hover:opacity-80"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 bg-white">
                <ShiroLogo className="h-7 w-7" aria-hidden="true" />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-sm font-bold tracking-tight text-black">
                  Shiro-03
                </span>
                <span className="text-[11px] font-normal text-neutral-500">
                  Aula interactiva en tiempo real
                </span>
              </span>
            </Link>
          </div>

          <DashboardBranchedNav
            subjects={allSubjects}
            activePath={`/materias/${subject.id}`}
            isProfessor={isProfessor}
          />
        </div>

        {/* Parte central: Información de la materia + Perfil del usuario */}
        <div className="my-8 space-y-6 lg:my-auto lg:py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-xs font-bold uppercase tracking-[0.16em]"
                style={{ color: 'var(--subject-accent)' }}
              >
                {semesterMeta.ordinal} Semestre
              </span>
              <span className="text-neutral-300">·</span>
              <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-neutral-600">
                Grupo {subject.group_code}
              </span>
            </div>

            <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-black xl:text-4xl">
              {subject.name}
            </h1>

            <div className="mt-3 space-y-1 text-xs leading-relaxed text-neutral-600">
              <p className="font-medium">
                {subject.schedule_days?.length
                  ? subject.schedule_days.join(' · ')
                  : 'Horario por definir'}{' '}
                ·{' '}
                <span className="font-mono">
                  {formatShortTime(subject.start_time)} –{' '}
                  {formatShortTime(subject.end_time)} h
                </span>
              </p>
              <p className="text-neutral-500">
                {sortedSessions.length}{' '}
                {sortedSessions.length === 1
                  ? 'sesión programada'
                  : 'sesiones programadas'}
                {isProfessor
                  ? ' · Haz clic en una tarjeta para abrir las acciones docentes.'
                  : ' · Selecciona una tarjeta para entrar a la presentación.'}
              </p>
            </div>
          </div>

          <div className="border-t border-neutral-200 pt-4">
            <p className="font-mono text-xs text-neutral-500">
              {isProfessor
                ? `Docente · ${user.account_number}`
                : `Grupo ${user.group_code} · ${user.account_number}`}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-black">
              {formatFullName(user)}
            </p>
          </div>

          {isProfessor && (
            <div className="pt-1">
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 bg-black px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-neutral-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Nueva sesión de clase
              </button>
            </div>
          )}
        </div>

        {/* Parte inferior: Cerrar sesión */}
        <div className="flex items-center justify-between gap-4 border-t border-neutral-100 pt-5">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-2 text-xs font-medium text-neutral-600 transition hover:text-black disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{loggingOut ? 'Saliendo...' : 'Cerrar sesión'}</span>
          </button>
        </div>
      </aside>

      {/* ====================================================================
          ÁREA DERECHA DE SESIONES (4 de 6 espacios en escritorio)
         ==================================================================== */}
      <main className="flex flex-col bg-white px-6 py-8 sm:px-8 lg:col-span-4 lg:h-full lg:overflow-y-auto lg:px-10 lg:py-10 xl:px-12 xl:py-12">
        {feedbackBanner && (
          <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <Check className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{feedbackBanner}</span>
          </div>
        )}

        {sortedSessions.length === 0 ? (
          <section className="flex flex-1 flex-col items-center justify-center py-16 text-center">
            <Layers className="h-10 w-10 text-neutral-300" />
            <h2 className="mt-4 text-base font-semibold text-black">
              Aún no hay sesiones programadas en esta materia
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-neutral-500">
              {isProfessor
                ? 'Agrega una sesión con tu enlace compartido de Google Slides y una imagen de portada para mostrarla como tarjeta interactiva.'
                : 'Cuando el profesor publique las sesiones del curso aparecerán ordenadas aquí.'}
            </p>
            {isProfessor && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-6 inline-flex items-center gap-2 bg-black px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-neutral-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Crear primera sesión
              </button>
            )}
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 2xl:grid-cols-3">
            {sortedSessions.map((sess, idx) => {
              const sessionNum = String(idx + 1).padStart(2, '0');
              const isToday = isSessionTodayInMexico(sess.session_date);
              const isHighlighted = sess.is_live || isToday;
              const inReview = isSessionInReviewMode(sess);
              const hasBgImage = Boolean(sess.background_image_url);

              const backContent = isProfessor ? (
                <div className="flex h-full w-full flex-col justify-between bg-[#11131A] p-5 text-white">
                  {/* Barra superior de acento */}
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className="font-mono text-[10px] font-bold uppercase tracking-[0.18em]"
                          style={{ color: 'var(--subject-accent)' }}
                        >
                          Sesión {sessionNum} · Acciones
                        </span>
                        <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-white">
                          {sess.title}
                        </h3>
                      </div>
                      <span
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/75 transition hover:bg-white/15 hover:text-white"
                        title="Voltear tarjeta"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </span>
                    </div>

                    {/* Acciones principales */}
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <Link
                        href={`/profesor/sesiones/${sess.id}/control`}
                        onClick={(e) => e.stopPropagation()}
                        className="btn-accent col-span-2 inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold"
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        Abrir control remoto
                      </Link>

                      <Link
                        href={`/profesor/sesiones/${sess.id}/proyector`}
                        target="_blank"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-2.5 py-2 text-[11px] font-medium text-white/90 transition hover:bg-white/12"
                      >
                        <MonitorPlay className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Proyector</span>
                      </Link>

                      <Link
                        href={`/profesor/sesiones/${sess.id}/quizzes`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-2.5 py-2 text-[11px] font-medium text-white/90 transition hover:bg-white/12"
                      >
                        <ListChecks className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Quizzes</span>
                      </Link>

                      <Link
                        href={`/sesiones/${sess.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-2.5 py-2 text-[11px] font-medium text-white/85 transition hover:bg-white/12 hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        <span>Ver como estudiante</span>
                      </Link>
                    </div>
                  </div>

                  {/* Utilidades inferiores: Resincronizar, Editar, Eliminar */}
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                    {sess.google_slides_url ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleResyncPdf(sess);
                        }}
                        disabled={resyncingId === sess.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white/85 transition hover:bg-white/15 disabled:opacity-50"
                        title="Resincronizar PDF desde Google Slides"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${
                            resyncingId === sess.id ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Resincronizar</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-white/40">
                        Sin Google Slides
                      </span>
                    )}

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(sess);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white/90 transition hover:bg-white/15"
                        title="Editar sesión y fondo"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteSession(sess);
                        }}
                        className="inline-flex items-center justify-center rounded-lg border border-white/12 bg-white/5 p-1.5 text-white/70 transition hover:border-red-400/50 hover:bg-red-500/20 hover:text-red-200"
                        title="Eliminar sesión"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : null;

              return (
                <div
                  key={sess.id}
                  className="w-full"
                  onMouseEnter={() => {
                    router.prefetch(
                      isProfessor
                        ? `/profesor/sesiones/${sess.id}/control`
                        : `/sesiones/${sess.id}`
                    );
                    if (sess.pdf_public_url) {
                      void import('@/lib/pdf-client').then((mod) =>
                        mod.preloadPdfDocument(sess.pdf_public_url!)
                      );
                    }
                  }}
                >
                  <TiltedCard
                    imageSrc={sess.background_image_url ?? undefined}
                    altText={sess.title}
                    captionText={`Sesión ${sessionNum} · ${sess.title}`}
                    containerWidth="100%"
                    containerHeight="360px"
                    imageWidth="100%"
                    imageHeight="360px"
                    rotateAmplitude={12}
                    scaleOnHover={1.04}
                    glare={0.45}
                    shadow={0.45}
                    radius={18}
                    introDelay={idx * 70}
                    backContent={backContent}
                    flipOnClick={isProfessor}
                    onClick={
                      !isProfessor
                        ? () => navigateWithTransition(`/sesiones/${sess.id}`)
                        : undefined
                    }
                  >
                    {/* Fondo de respaldo si la sesión no tiene imagen configurada */}
                    {!hasBgImage && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(145deg, var(--subject-accent) 0%, #11131A 100%)',
                        }}
                      />
                    )}

                    {/* Capa de contraste editorial para legibilidad del texto blanco */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/30"
                    />

                    {/* Tinte sutil del color de la materia si está en vivo */}
                    {sess.is_live && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-25 mix-blend-multiply"
                        style={{ backgroundColor: 'var(--subject-accent)' }}
                      />
                    )}

                    {/* Contenido flotante en 3D */}
                    <TiltedCardLayer
                      depth={24}
                      className="pointer-events-none flex flex-col justify-between p-6 text-white"
                    >
                      {/* Fila superior: número de sesión y badges de estado */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-full border border-white/30 bg-black/35 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white backdrop-blur-xs">
                          Sesión {sessionNum}
                        </span>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {sess.is_live && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-white shadow-sm"
                              style={{
                                backgroundColor: 'var(--subject-accent)',
                              }}
                            >
                              <Radio className="h-2.5 w-2.5 animate-pulse" />
                              En vivo
                            </span>
                          )}

                          {isToday && !sess.is_live && (
                            <span className="inline-flex items-center rounded-full border border-white/40 bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-white backdrop-blur-xs">
                              Hoy
                            </span>
                          )}

                          {inReview && !isHighlighted && (
                            <span className="inline-flex items-center rounded-full border border-white/25 bg-black/40 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-widest text-white/90 backdrop-blur-xs">
                              Repaso
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Bloque inferior: título, fecha/hora, conteos y CTA */}
                      <div className="space-y-3.5">
                        <div>
                          <h2 className="line-clamp-2 text-xl font-bold leading-snug tracking-tight text-white drop-shadow-xs">
                            {sess.title}
                          </h2>

                          <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-white/85">
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar className="h-3 w-3 text-white/75" />
                              {formatSessionDateLong(sess.session_date)}
                            </span>
                            <span className="inline-flex items-center gap-1.5 font-mono">
                              <Clock className="h-3 w-3 text-white/75" />
                              {formatShortTime(sess.start_time)} –{' '}
                              {formatShortTime(sess.end_time)} h
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium text-white/80">
                          <span className="inline-flex items-center gap-1 rounded-md bg-white/12 px-2 py-0.5 backdrop-blur-xs">
                            <FileText className="h-3 w-3" />
                            {sess.total_slides > 0
                              ? `${sess.total_slides} diapositivas`
                              : 'Sin PDF'}
                          </span>
                          {sess.quizzes_count > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-white/12 px-2 py-0.5 backdrop-blur-xs">
                              <ListChecks className="h-3 w-3" />
                              {sess.quizzes_count}{' '}
                              {sess.quizzes_count === 1 ? 'quiz' : 'quizzes'}
                            </span>
                          )}
                          {sess.resources.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-white/12 px-2 py-0.5 backdrop-blur-xs">
                              <Link2 className="h-3 w-3" />
                              {sess.resources.length}{' '}
                              {sess.resources.length === 1
                                ? 'recurso'
                                : 'recursos'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between border-t border-white/20 pt-3 text-xs font-semibold text-white">
                          <span>
                            {isProfessor
                              ? 'Clic para opciones'
                              : sess.is_live
                                ? 'Entrar a clase en vivo'
                                : inReview
                                  ? 'Repasar sesión'
                                  : 'Abrir presentación'}
                          </span>
                          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/50 bg-white/15 text-white backdrop-blur-xs">
                            {isProfessor ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowRight className="h-3.5 w-3.5" />
                            )}
                          </span>
                        </div>
                      </div>
                    </TiltedCardLayer>
                  </TiltedCard>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* ====================================================================
          MODAL DOCENTE PARA CREAR / EDITAR SESIÓN
         ==================================================================== */}
      {modalOpen && isProfessor && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 text-black shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-black">
                  {editingSession
                    ? 'Editar sesión de clase'
                    : 'Nueva sesión de clase'}
                </h2>
                <p className="text-xs text-neutral-500">
                  Configura horario, imagen de fondo, presentación de Google
                  Slides y enlaces externos de apoyo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSession} className="mt-5 space-y-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                  Título de la sesión *
                </label>
                <input
                  type="text"
                  placeholder="Ej. Unidad 3: Retículas modulares y jerarquía tipográfica"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Fecha de la sesión *
                  </label>
                  <input
                    type="date"
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-black outline-none focus:border-black"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Hora inicio *
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-black outline-none focus:border-black"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Hora término *
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-black outline-none focus:border-black"
                    required
                  />
                </div>
              </div>

              {/* URL de fondo de tarjeta */}
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-neutral-700">
                  <ImageIcon className="h-3.5 w-3.5 text-neutral-500" />
                  URL de imagen de fondo de la tarjeta
                </label>
                <input
                  type="url"
                  placeholder="https://ejemplo.com/imagen-sesion.jpg"
                  value={backgroundImageUrl}
                  onChange={(e) => setBackgroundImageUrl(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
                />
                <p className="mt-1.5 text-[11px] text-neutral-500">
                  Opcional. Si se deja vacía, la tarjeta usará el color de
                  acento de la materia.
                </p>
              </div>

              {/* Google Slides -> Supabase Storage */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-neutral-800">
                    Enlace compartido de Google Slides (con permiso de lectura
                    público)
                  </label>

                  {editingSession && googleSlidesUrl.trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        handleResyncPdf(editingSession, googleSlidesUrl.trim())
                      }
                      disabled={resyncingId === editingSession.id || saving}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 transition hover:bg-neutral-100 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          resyncingId === editingSession.id
                            ? 'animate-spin'
                            : ''
                        }`}
                      />
                      Resincronizar PDF ahora
                    </button>
                  )}
                </div>

                <input
                  type="url"
                  placeholder="https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit?usp=sharing"
                  value={googleSlidesUrl}
                  onChange={(e) => setGoogleSlidesUrl(e.target.value)}
                  className="mt-2.5 w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-xs text-black placeholder-neutral-400 outline-none focus:border-black"
                />

                <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
                  Usa el botón <strong>Compartir</strong> de Google Slides con
                  acceso{' '}
                  <em>&ldquo;Cualquier persona con el enlace: Lector&rdquo;</em>
                  . El servidor descargará el PDF automáticamente y lo servirá
                  desde Supabase Storage.
                </p>

                {editingSession?.pdf_public_url && (
                  <div className="mt-2.5 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    <span>
                      PDF sincronizado actualmente:{' '}
                      {editingSession.total_slides} diapositivas
                    </span>
                    <a
                      href={editingSession.pdf_public_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium underline hover:opacity-80"
                    >
                      Ver PDF
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>

              {/* Recursos externos de apoyo */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-medium text-neutral-800">
                      Enlaces externos de apoyo (botón &ldquo;Recursos&rdquo;)
                    </h3>
                    <p className="text-[11px] text-neutral-500">
                      Lecturas, repositorios, videos o plantillas para los
                      estudiantes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addResourceField}
                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 transition hover:bg-neutral-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar enlace
                  </button>
                </div>

                {resources.length > 0 && (
                  <div className="mt-3 space-y-2.5">
                    {resources.map((resItem, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2 sm:grid-cols-12"
                      >
                        <input
                          type="text"
                          placeholder="Título (ej. Lectura PDF / Figma)"
                          value={resItem.title}
                          onChange={(e) =>
                            updateResourceField(idx, 'title', e.target.value)
                          }
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black outline-none focus:border-black sm:col-span-5"
                        />
                        <input
                          type="url"
                          placeholder="https://..."
                          value={resItem.url}
                          onChange={(e) =>
                            updateResourceField(idx, 'url', e.target.value)
                          }
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 font-mono text-xs text-black outline-none focus:border-black sm:col-span-6"
                        />
                        <button
                          type="button"
                          onClick={() => removeResourceField(idx)}
                          className="flex items-center justify-center rounded-lg border border-neutral-300 bg-white p-2 text-neutral-500 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 sm:col-span-1"
                          title="Quitar enlace"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 border-t border-neutral-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="rounded-xl border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 hover:text-black"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-black px-5 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {googleSlidesUrl.trim()
                        ? 'Sincronizando PDF y guardando...'
                        : 'Guardando...'}
                    </>
                  ) : editingSession ? (
                    'Guardar cambios'
                  ) : (
                    'Crear sesión'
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
