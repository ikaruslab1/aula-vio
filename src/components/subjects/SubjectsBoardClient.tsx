'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  Clock,
  Loader2,
  Palette,
  Pencil,
  Plus,
  Radio,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_ACCENT_HEX,
  SUBJECT_COLOR_PRESETS,
  getSubjectAccentStyle,
  normalizeHexColor,
} from '@/lib/theme';
import { formatShortTime } from '@/lib/timezone';
import type { SessionUser, SubjectRow } from '@/types/database';

export interface SubjectWithMeta extends SubjectRow {
  sessions_count: number;
  has_live_session: boolean;
}

interface SubjectsBoardClientProps {
  user: SessionUser;
  initialSubjects: SubjectWithMeta[];
}

const WEEK_DAYS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export function SubjectsBoardClient({
  user,
  initialSubjects,
}: SubjectsBoardClientProps) {
  const isProfessor = user.role === 'professor';
  const [subjects, setSubjects] = useState<SubjectWithMeta[]>(initialSubjects);

  // Estado modal crear/editar materia
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectWithMeta | null>(
    null
  );
  const [name, setName] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [scheduleDays, setScheduleDays] = useState<string[]>([
    'Martes',
    'Jueves',
  ]);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [accentColor, setAccentColor] = useState<string>(DEFAULT_ACCENT_HEX);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { assignedSubjects, otherSubjects } = useMemo(() => {
    if (isProfessor) {
      return { assignedSubjects: subjects, otherSubjects: [] };
    }

    const studentGroup = user.group_code.trim().toUpperCase();
    const assigned: SubjectWithMeta[] = [];
    const others: SubjectWithMeta[] = [];

    for (const subj of subjects) {
      if (subj.group_code.trim().toUpperCase() === studentGroup) {
        assigned.push(subj);
      } else {
        others.push(subj);
      }
    }

    return { assignedSubjects: assigned, otherSubjects: others };
  }, [subjects, isProfessor, user.group_code]);

  function openCreateModal() {
    setEditingSubject(null);
    setName('');
    setGroupCode('');
    setScheduleDays(['Lunes', 'Miércoles']);
    setStartTime('09:00');
    setEndTime('11:00');
    setAccentColor(DEFAULT_ACCENT_HEX);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(subj: SubjectWithMeta) {
    setEditingSubject(subj);
    setName(subj.name);
    setGroupCode(subj.group_code);
    setScheduleDays(subj.schedule_days ?? []);
    setStartTime(formatShortTime(subj.start_time));
    setEndTime(formatShortTime(subj.end_time));
    setAccentColor(normalizeHexColor(subj.accent_color));
    setFormError(null);
    setModalOpen(true);
  }

  function toggleDay(day: string) {
    setScheduleDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : WEEK_DAYS.filter((d) => d === day || prev.includes(d))
    );
  }

  async function handleSaveSubject(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);

    try {
      const endpoint = editingSubject
        ? `/api/profesor/subjects/${editingSubject.id}`
        : '/api/profesor/subjects';
      const method = editingSubject ? 'PATCH' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          group_code: groupCode,
          schedule_days: scheduleDays,
          start_time: startTime,
          end_time: endTime,
          accent_color: accentColor,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'No se pudo guardar la materia.');
        return;
      }

      const saved = data.subject as SubjectRow;
      if (editingSubject) {
        setSubjects((prev) =>
          prev.map((s) =>
            s.id === saved.id
              ? {
                  ...saved,
                  sessions_count: s.sessions_count,
                  has_live_session: s.has_live_session,
                }
              : s
          )
        );
      } else {
        setSubjects((prev) => [
          ...prev,
          {
            ...saved,
            sessions_count: 0,
            has_live_session: false,
          },
        ]);
      }

      setModalOpen(false);
    } catch {
      setFormError('Error de red al guardar la materia.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSubject(subj: SubjectWithMeta) {
    const ok = window.confirm(
      `¿Eliminar la materia "${subj.name}" (Grupo ${subj.group_code})? Esto eliminará todas sus sesiones, diapositivas y quizzes asociados.`
    );
    if (!ok) return;

    try {
      const res = await fetch(`/api/profesor/subjects/${subj.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setSubjects((prev) => prev.filter((s) => s.id !== subj.id));
      }
    } catch {
      // Ignorar fallo de red
    }
  }

  function renderSubjectCard(subj: SubjectWithMeta, highlighted: boolean) {
    const themeStyle = getSubjectAccentStyle(subj.accent_color);

    return (
      <div
        key={subj.id}
        style={themeStyle}
        className={`group relative flex flex-col justify-between rounded-2xl border bg-[#11131A] p-6 transition duration-200 hover:-translate-y-0.5 ${
          subj.has_live_session || highlighted
            ? 'card-accent-glow'
            : 'border-white/10 hover:border-white/20'
        }`}
      >
        {/* Franja cromática superior */}
        <div
          className="absolute inset-x-0 top-0 h-1 rounded-t-2xl"
          style={{ backgroundColor: 'var(--subject-accent)' }}
        />

        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-accent inline-flex items-center rounded-lg px-2.5 py-1 font-mono text-xs font-semibold">
                Grupo {subj.group_code}
              </span>

              {subj.has_live_session && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                  <Radio className="h-3 w-3 animate-pulse" />
                  Sesión en vivo
                </span>
              )}
            </div>

            {isProfessor && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEditModal(subj)}
                  className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/8 hover:text-white"
                  title="Editar materia"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSubject(subj)}
                  className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-300"
                  title="Eliminar materia"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          <Link href={`/materias/${subj.id}`} className="mt-4 block">
            <h3 className="text-xl font-semibold tracking-tight text-white transition group-hover:opacity-90">
              {subj.name}
            </h3>
          </Link>

          <div className="mt-4 space-y-2 text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <Calendar
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: 'var(--subject-accent)' }}
              />
              <span>
                {subj.schedule_days?.length
                  ? subj.schedule_days.join(', ')
                  : 'Horario por definir'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Clock
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: 'var(--subject-accent)' }}
              />
              <span className="font-mono">
                {formatShortTime(subj.start_time)} –{' '}
                {formatShortTime(subj.end_time)} h
              </span>
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-white/8 pt-4">
          <span className="text-xs text-zinc-500">
            {subj.sessions_count}{' '}
            {subj.sessions_count === 1 ? 'sesión programada' : 'sesiones programadas'}
          </span>

          <Link
            href={`/materias/${subj.id}`}
            className="btn-accent inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            Entrar a sesiones
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* Encabezado principal */}
      <div className="flex flex-col justify-between gap-5 border-b border-white/8 pb-6 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-zinc-400">
            {isProfessor
              ? 'Panel Docente · Ciclo Académico Activo'
              : `Estudiante · Grupo asignado ${user.group_code}`}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">
            Materias y Cursos
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-zinc-400">
            {isProfessor
              ? 'Administra tus asignaturas, colores distintivos y accede a las sesiones interactivas en vivo.'
              : 'Ingresa a tus materias asignadas o consulta cualquier otra asignatura disponible como oyente.'}
          </p>
        </div>

        {isProfessor && (
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/profesor/estudiantes"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#141722] px-3.5 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
            >
              <Users className="h-4 w-4 text-blue-400" />
              Gestión de estudiantes
            </Link>
            <Link
              href="/profesor/reportes"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#141722] px-3.5 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
            >
              <BarChart3 className="h-4 w-4 text-emerald-400" />
              Historial y calificaciones
            </Link>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              <Plus className="h-4 w-4" />
              Nueva materia
            </button>
          </div>
        )}
      </div>

      {/* Listado de materias */}
      {subjects.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/8 bg-[#11131A] px-6 py-16 text-center">
          <BookOpen className="h-11 w-11 text-zinc-600" />
          <h2 className="mt-4 text-lg font-semibold text-white">
            Aún no hay materias activas registradas
          </h2>
          <p className="mt-1 max-w-md text-sm text-zinc-400">
            {isProfessor
              ? 'Crea tu primera materia asignándole grupo, días de clase y un color de acento académico.'
              : 'El profesor todavía no ha publicado materias activas en este periodo.'}
          </p>
          {isProfessor && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              <Plus className="h-4 w-4" />
              Crear primera materia
            </button>
          )}
        </div>
      ) : isProfessor ? (
        <section className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {subjects.map((subj) => renderSubjectCard(subj, false))}
        </section>
      ) : (
        <div className="space-y-12">
          {/* Sección superior destacada para el grupo del estudiante */}
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-400" />
              <h2 className="text-base font-semibold text-white">
                Tus materias asignadas (Grupo {user.group_code})
              </h2>
            </div>

            {assignedSubjects.length > 0 ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                {assignedSubjects.map((subj) => renderSubjectCard(subj, true))}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/8 bg-[#11131A] p-5 text-sm text-zinc-400">
                No hay materias registradas con el grupo exacto{' '}
                <span className="font-mono font-semibold text-zinc-200">
                  {user.group_code}
                </span>
                . Puedes ingresar libremente a cualquiera de las materias disponibles abajo.
              </div>
            )}
          </section>

          {/* Resto de materias disponibles */}
          {otherSubjects.length > 0 && (
            <section className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-200">
                  Otras materias disponibles
                </h2>
                <p className="text-xs text-zinc-500">
                  Acceso abierto si cursas más de una asignatura con el profesor o asistes como oyente.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                {otherSubjects.map((subj) => renderSubjectCard(subj, false))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Modal docente para crear / editar materia */}
      {modalOpen && isProfessor && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            style={getSubjectAccentStyle(accentColor)}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/12 bg-[#141722] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  {editingSubject ? 'Editar materia' : 'Nueva materia'}
                </h2>
                <p className="text-xs text-zinc-400">
                  Define el grupo, horario y color dinámico que identificarán sus sesiones.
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

            <form onSubmit={handleSaveSubject} className="mt-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Nombre de la materia *
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Diseño Editorial Digital"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Grupo *
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. 1501"
                    value={groupCode}
                    onChange={(e) => setGroupCode(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 font-mono text-sm uppercase text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-medium text-zinc-300">
                  Días de clase *
                </label>
                <div className="flex flex-wrap gap-2">
                  {WEEK_DAYS.map((day) => {
                    const active = scheduleDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'badge-accent font-semibold'
                            : 'border-white/10 bg-[#0B0D13] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Hora de inicio *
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
                    Hora de término *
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

              {/* Selector de color de acento dinámico */}
              <div className="rounded-xl border border-white/8 bg-[#0C0E15] p-4">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                    <Palette className="h-4 w-4 text-zinc-400" />
                    Color de acento de la materia
                  </label>
                  <span className="btn-accent rounded-lg px-2.5 py-1 text-xs font-semibold">
                    Vista previa contraste
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  {SUBJECT_COLOR_PRESETS.map((preset) => {
                    const selected =
                      normalizeHexColor(accentColor) ===
                      normalizeHexColor(preset.hex);
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => setAccentColor(preset.hex)}
                        title={preset.name}
                        style={{ backgroundColor: preset.hex }}
                        className={`h-7 w-7 rounded-full transition ${
                          selected
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0C0E15]'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                      />
                    );
                  })}

                  <div className="ml-auto flex items-center gap-2">
                    <input
                      type="color"
                      value={normalizeHexColor(accentColor)}
                      onChange={(e) =>
                        setAccentColor(e.target.value.toUpperCase())
                      }
                      className="h-8 w-8 cursor-pointer rounded border border-white/15 bg-transparent"
                      aria-label="Selector de color personalizado"
                    />
                    <input
                      type="text"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      maxLength={7}
                      className="w-24 rounded-lg border border-white/12 bg-[#141722] px-2.5 py-1.5 font-mono text-xs uppercase text-white outline-none"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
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
                      Guardando...
                    </>
                  ) : editingSubject ? (
                    'Guardar cambios'
                  ) : (
                    'Crear materia'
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
