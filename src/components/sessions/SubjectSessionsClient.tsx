'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Layers,
  Link2,
  ListChecks,
  Loader2,
  MonitorPlay,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSubjectAccentStyle } from '@/lib/theme';
import {
  formatSessionDateLong,
  formatShortTime,
  getMexicoDateISO,
  isSessionInReviewMode,
  isSessionTodayInMexico,
} from '@/lib/timezone';
import type {
  SessionResourceRow,
  SessionRow,
  SessionUser,
  SubjectRow,
} from '@/types/database';

export interface SessionCardItem extends SessionRow {
  resources: SessionResourceRow[];
  quizzes_count: number;
}

interface SubjectSessionsClientProps {
  user: SessionUser;
  subject: SubjectRow;
  initialSessions: SessionCardItem[];
}

interface EditableResourceItem {
  title: string;
  url: string;
}

export function SubjectSessionsClient({
  user,
  subject,
  initialSessions,
}: SubjectSessionsClientProps) {
  const isProfessor = user.role === 'professor';
  const [sessions, setSessions] = useState<SessionCardItem[]>(initialSessions);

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
  const [googleSlidesUrl, setGoogleSlidesUrl] = useState('');
  const [resources, setResources] = useState<EditableResourceItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Estado de resincronización PDF
  const [resyncingId, setResyncingId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  // Suscripción Realtime a cambios de estado `is_live` / `has_ended` / `total_slides` de la materia
  useEffect(() => {
    let channel: ReturnType<
      ReturnType<typeof getBrowserSupabaseClient>['channel']
    > | null = null;

    try {
      const supabase = getBrowserSupabaseClient();
      channel = supabase
        .channel(`subject-sessions:${subject.id}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'sessions',
            filter: `subject_id=eq.${subject.id}`,
          },
          (payload) => {
            const updated = payload.new as SessionRow;
            setSessions((prev) =>
              prev.map((item) =>
                item.id === updated.id ? { ...item, ...updated } : item
              )
            );
          }
        )
        .subscribe();
    } catch {
      // Ignorar si las llaves aún no están configuradas localmente
    }

    return () => {
      if (channel) {
        const supabase = getBrowserSupabaseClient();
        void supabase.removeChannel(channel);
      }
    };
  }, [subject.id]);

  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => {
      const dateCmp = a.session_date.localeCompare(b.session_date);
      if (dateCmp !== 0) return dateCmp;
      return a.start_time.localeCompare(b.start_time);
    });
  }, [sessions]);

  function openCreateModal() {
    setEditingSession(null);
    setTitle('');
    setSessionDate(getMexicoDateISO());
    setStartTime(formatShortTime(subject.start_time));
    setEndTime(formatShortTime(subject.end_time));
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

  return (
    <div style={subjectThemeStyle} className="space-y-8">
      {/* Cabecera de la materia */}
      <div className="rounded-2xl border border-white/10 bg-[#11131A] p-6 sm:p-8">
        <Link
          href="/materias"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a todas las materias
        </Link>

        <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="badge-accent rounded-lg px-2.5 py-1 font-mono text-xs font-semibold">
                Grupo {subject.group_code}
              </span>
              <span className="text-xs text-zinc-400">
                {subject.schedule_days.join(', ')} ·{' '}
                {formatShortTime(subject.start_time)} –{' '}
                {formatShortTime(subject.end_time)} h
              </span>
            </div>

            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              {subject.name}
            </h1>
          </div>

          {isProfessor && (
            <button
              type="button"
              onClick={openCreateModal}
              className="btn-accent inline-flex items-center gap-2 self-start rounded-xl px-4 py-2.5 text-xs font-semibold lg:self-auto"
            >
              <Plus className="h-4 w-4" />
              Nueva sesión de clase
            </button>
          )}
        </div>
      </div>

      {feedbackBanner && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <Check className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{feedbackBanner}</span>
        </div>
      )}

      {/* Lista cronológica de sesiones */}
      {sortedSessions.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/8 bg-[#11131A] px-6 py-16 text-center">
          <Layers className="h-10 w-10 text-zinc-600" />
          <h2 className="mt-4 text-base font-semibold text-white">
            Aún no hay sesiones programadas en esta materia
          </h2>
          <p className="mt-1 max-w-md text-sm text-zinc-400">
            {isProfessor
              ? 'Agrega una sesión con tu enlace compartido de Google Slides para extraer automáticamente las diapositivas en alta definición.'
              : 'Cuando el profesor publique las sesiones del curso aparecerán ordenadas aquí.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {sortedSessions.map((sess, idx) => {
            const isToday = isSessionTodayInMexico(sess.session_date);
            const isHighlighted = sess.is_live || isToday;
            const inReview = isSessionInReviewMode(sess);

            return (
              <article
                key={sess.id}
                className={`relative rounded-2xl border p-5 transition sm:p-6 ${
                  isHighlighted
                    ? 'card-accent-glow bg-[#131722]'
                    : 'border-white/8 bg-[#0E1017] opacity-85 hover:border-white/16 hover:opacity-100'
                }`}
              >
                <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
                  {/* Información principal clickeable */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-zinc-500">
                        Sesión {String(idx + 1).padStart(2, '0')}
                      </span>

                      {sess.is_live && (
                        <span className="btn-accent inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold">
                          <Radio className="h-3 w-3 animate-pulse" />
                          En vivo ahora
                        </span>
                      )}

                      {isToday && !sess.is_live && (
                        <span className="badge-accent inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold">
                          Hoy
                        </span>
                      )}

                      {inReview && !isHighlighted && (
                        <span className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-zinc-400">
                          Disponible para repaso
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/sesiones/${sess.id}`}
                      className="mt-2 block group"
                    >
                      <h2
                        className={`text-lg font-semibold tracking-tight transition sm:text-xl ${
                          isHighlighted
                            ? 'text-white group-hover:opacity-90'
                            : 'text-zinc-200 group-hover:text-white'
                        }`}
                      >
                        {sess.title}
                      </h2>
                    </Link>

                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar
                          className="h-3.5 w-3.5"
                          style={
                            isHighlighted
                              ? { color: 'var(--subject-accent)' }
                              : undefined
                          }
                        />
                        {formatSessionDateLong(sess.session_date)}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Clock
                          className="h-3.5 w-3.5"
                          style={
                            isHighlighted
                              ? { color: 'var(--subject-accent)' }
                              : undefined
                          }
                        />
                        {formatShortTime(sess.start_time)} –{' '}
                        {formatShortTime(sess.end_time)} h
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-zinc-500" />
                        {sess.total_slides > 0
                          ? `${sess.total_slides} diapositivas`
                          : 'Sin PDF sincronizado'}
                      </span>
                      {sess.quizzes_count > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                          <ListChecks className="h-3.5 w-3.5 text-zinc-500" />
                          {sess.quizzes_count}{' '}
                          {sess.quizzes_count === 1 ? 'quiz' : 'quizzes'}
                        </span>
                      )}
                      {sess.resources.length > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                          <Link2 className="h-3.5 w-3.5 text-zinc-500" />
                          {sess.resources.length}{' '}
                          {sess.resources.length === 1 ? 'recurso' : 'recursos'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Acciones según rol */}
                  {!isProfessor ? (
                    <div className="shrink-0">
                      <Link
                        href={`/sesiones/${sess.id}`}
                        className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                          isHighlighted
                            ? 'btn-accent'
                            : 'border border-white/12 bg-[#171A24] text-zinc-200 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {sess.is_live
                          ? 'Entrar a clase en vivo'
                          : inReview
                            ? 'Repasar sesión'
                            : 'Abrir presentación'}
                      </Link>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/profesor/sesiones/${sess.id}/quizzes`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#171B27] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
                      >
                        <ListChecks className="h-3.5 w-3.5" />
                        Editar quizzes
                      </Link>

                      <Link
                        href={`/profesor/sesiones/${sess.id}/proyector`}
                        target="_blank"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#171B27] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
                      >
                        <MonitorPlay className="h-3.5 w-3.5" />
                        Abrir vista proyector
                      </Link>

                      <Link
                        href={`/profesor/sesiones/${sess.id}/control`}
                        className="btn-accent inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        Abrir control remoto
                      </Link>

                      <Link
                        href={`/sesiones/${sess.id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#171B27] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Ver como estudiante
                      </Link>

                      {sess.google_slides_url && (
                        <button
                          type="button"
                          onClick={() => handleResyncPdf(sess)}
                          disabled={resyncingId === sess.id}
                          title="Resincronizar PDF desde Google Slides"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#171B27] px-2.5 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              resyncingId === sess.id ? 'animate-spin' : ''
                            }`}
                          />
                          <span className="hidden xl:inline">
                            Resincronizar PDF
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditModal(sess)}
                        title="Editar sesión y recursos"
                        className="rounded-xl border border-white/10 bg-[#171B27] p-2 text-zinc-300 transition hover:bg-white/10 hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteSession(sess)}
                        title="Eliminar sesión"
                        className="rounded-xl border border-white/10 bg-[#171B27] p-2 text-zinc-400 transition hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal docente para crear / editar sesión */}
      {modalOpen && isProfessor && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/12 bg-[#141722] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/8 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  {editingSession ? 'Editar sesión de clase' : 'Nueva sesión de clase'}
                </h2>
                <p className="text-xs text-zinc-400">
                  Configura horario, presentación de Google Slides y enlaces externos de apoyo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSession} className="mt-5 space-y-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Título de la sesión *
                </label>
                <input
                  type="text"
                  placeholder="Ej. Unidad 3: Retículas modulares y jerarquía tipográfica"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Fecha de la sesión *
                  </label>
                  <input
                    type="date"
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Hora inicio *
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Hora término *
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>
              </div>

              {/* Google Slides -> Supabase Storage */}
              <div className="rounded-xl border border-white/8 bg-[#0C0E15] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-zinc-200">
                    Enlace compartido de Google Slides (con permiso de lectura público)
                  </label>

                  {editingSession && googleSlidesUrl.trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        handleResyncPdf(editingSession, googleSlidesUrl.trim())
                      }
                      disabled={resyncingId === editingSession.id || saving}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#181C29] px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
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
                  className="mt-2.5 w-full rounded-xl border border-white/12 bg-[#141722] px-3.5 py-2.5 font-mono text-xs text-white placeholder-zinc-600 outline-none focus:border-blue-500"
                />

                <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                  Usa el botón <strong>Compartir</strong> de Google Slides con acceso{' '}
                  <em>&ldquo;Cualquier persona con el enlace: Lector&rdquo;</em>. El servidor descargará el PDF automáticamente y lo servirá desde Supabase Storage.
                </p>

                {editingSession?.pdf_public_url && (
                  <div className="mt-2.5 flex items-center justify-between rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-3 py-2 text-xs text-emerald-200">
                    <span>
                      PDF sincronizado actualmente: {editingSession.total_slides}{' '}
                      diapositivas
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
              <div className="rounded-xl border border-white/8 bg-[#0C0E15] p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-medium text-zinc-200">
                      Enlaces externos de apoyo (botón &ldquo;Recursos&rdquo;)
                    </h3>
                    <p className="text-[11px] text-zinc-500">
                      Lecturas, repositorios, videos o plantillas para los estudiantes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addResourceField}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#181C29] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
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
                          className="rounded-lg border border-white/10 bg-[#141722] px-3 py-2 text-xs text-white outline-none sm:col-span-5"
                        />
                        <input
                          type="url"
                          placeholder="https://..."
                          value={resItem.url}
                          onChange={(e) =>
                            updateResourceField(idx, 'url', e.target.value)
                          }
                          className="rounded-lg border border-white/10 bg-[#141722] px-3 py-2 font-mono text-xs text-white outline-none sm:col-span-6"
                        />
                        <button
                          type="button"
                          onClick={() => removeResourceField(idx)}
                          className="flex items-center justify-center rounded-lg border border-white/10 bg-[#181C29] p-2 text-zinc-400 hover:text-red-300 sm:col-span-1"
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
                <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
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
                      Extrayendo PDF y guardando...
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
