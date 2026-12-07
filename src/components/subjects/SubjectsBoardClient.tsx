'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ImageIcon,
  Loader2,
  LogOut,
  Palette,
  Pencil,
  Plus,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import { ShiroLogo } from '@/components/brand/ShiroLogo';
import { DashboardBranchedNav } from '@/components/navigation/DashboardBranchedNav';
import { useAuthTransition } from '@/components/transitions/AuthTransitionProvider';
import {
  DEFAULT_SEMESTER,
  SEMESTER_OPTIONS,
  getSemesterMeta,
  normalizeSubjectDisplayFields,
} from '@/lib/subjects';
import {
  DEFAULT_ACCENT_HEX,
  SUBJECT_COLOR_PRESETS,
  getSubjectAccentStyle,
  normalizeHexColor,
} from '@/lib/theme';
import { formatShortTime, isScheduleDayTodayInMexico } from '@/lib/timezone';
import {
  formatFullName,
  type SessionUser,
  type SubjectRow,
  type SubjectSemester,
} from '@/types/database';

export interface SubjectWithMeta extends SubjectRow {
  sessions_count: number;
  has_live_session: boolean;
}

interface SubjectsBoardClientProps {
  user: SessionUser;
  initialSubjects: SubjectWithMeta[];
  todayWeekday: string;
}

const WEEK_DAYS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

const DESKTOP_SUBJECT_SLOTS = 3;

export function SubjectsBoardClient({
  user,
  initialSubjects,
  todayWeekday,
}: SubjectsBoardClientProps) {
  const { phase, navigateWithTransition, notifyDestinationReady } =
    useAuthTransition();
  const isHoldingWhite = phase === 'holding-white';
  const isRevealing = phase === 'revealing';
  const isTransitioningIn = isHoldingWhite || isRevealing;

  const isProfessor = user.role === 'professor';
  const [subjects, setSubjects] = useState<SubjectWithMeta[]>(initialSubjects);
  const [loggingOut, setLoggingOut] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);

  useEffect(() => {
    notifyDestinationReady('/materias');
  }, [notifyDestinationReady]);

  // Estado modal crear/editar materia
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectWithMeta | null>(
    null
  );
  const [name, setName] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [semester, setSemester] = useState<SubjectSemester>(DEFAULT_SEMESTER);
  const [backgroundImageUrl, setBackgroundImageUrl] = useState('');
  const [scheduleDays, setScheduleDays] = useState<string[]>([
    'Martes',
    'Jueves',
  ]);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [accentColor, setAccentColor] = useState<string>(DEFAULT_ACCENT_HEX);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Ordenar materias de izquierda a derecha por semestre ascendente
  const sortedSubjects = useMemo(() => {
    return [...subjects].sort((a, b) => {
      if (a.semester !== b.semester) return a.semester - b.semester;
      return a.created_at.localeCompare(b.created_at);
    });
  }, [subjects]);

  const totalPages = Math.max(
    1,
    Math.ceil(sortedSubjects.length / DESKTOP_SUBJECT_SLOTS)
  );
  const safePageIndex = Math.min(pageIndex, totalPages - 1);

  const visibleSubjects = useMemo(() => {
    const start = safePageIndex * DESKTOP_SUBJECT_SLOTS;
    return sortedSubjects.slice(start, start + DESKTOP_SUBJECT_SLOTS);
  }, [sortedSubjects, safePageIndex]);

  const emptyDesktopSlotsCount = Math.max(
    0,
    DESKTOP_SUBJECT_SLOTS - visibleSubjects.length
  );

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
    setEditingSubject(null);
    setName('');
    setGroupCode('');
    setSemester(DEFAULT_SEMESTER);
    setBackgroundImageUrl('');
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
    setSemester(
      (subj.semester >= 2 && subj.semester <= 6
        ? subj.semester
        : DEFAULT_SEMESTER) as SubjectSemester
    );
    setBackgroundImageUrl(subj.background_image_url ?? '');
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
          semester,
          background_image_url: backgroundImageUrl.trim() || null,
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

      const saved = normalizeSubjectDisplayFields(data.subject as SubjectRow);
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

  function renderSubjectColumn(subj: SubjectWithMeta, slotIndex: number) {
    const themeStyle = getSubjectAccentStyle(subj.accent_color);
    const semesterMeta = getSemesterMeta(subj.semester);
    const isTodayClass = isScheduleDayTodayInMexico(
      subj.schedule_days,
      todayWeekday
    );
    const isAssignedGroup =
      !isProfessor &&
      subj.group_code.trim().toUpperCase() ===
        user.group_code.trim().toUpperCase();
    const hasBgImage = Boolean(subj.background_image_url);

    return (
      <article
        key={subj.id}
        style={
          isTransitioningIn
            ? {
                ...themeStyle,
                transitionDelay: isRevealing ? `${110 + slotIndex * 90}ms` : '0ms',
              }
            : themeStyle
        }
        className={`group relative flex min-h-[380px] flex-col justify-between overflow-hidden border-b border-neutral-200 bg-white px-7 py-8 sm:px-8 lg:col-span-1 lg:h-full lg:min-h-0 lg:border-b-0 lg:border-l lg:border-neutral-200/80 lg:px-7 lg:py-9 xl:px-8 xl:py-10 ${
          slotIndex === 0 ? 'lg:border-l-0' : ''
        } ${
          isTransitioningIn
            ? `transition-[opacity,transform] duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isHoldingWhite
                  ? 'translate-y-4 opacity-0'
                  : 'translate-y-0 opacity-100'
              }`
            : 'transition-colors duration-500'
        }`}
      >
        {/* Capa de fondo con imagen + capa uniforme tintada con modo de fusión */}
        <div
          aria-hidden="true"
          style={{ isolation: 'isolate' }}
          className={`pointer-events-none absolute inset-0 overflow-hidden bg-neutral-900 transition-opacity duration-500 ease-out ${
            isTodayClass ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          {hasBgImage ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={subj.background_image_url ?? undefined}
                alt=""
                loading={isTodayClass ? 'eager' : 'lazy'}
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-105"
              />
              {/* Capa de color uniforme con modo de fusión que tiñe la imagen */}
              <div
                className="absolute inset-0 opacity-80 mix-blend-multiply"
                style={{ backgroundColor: 'var(--subject-accent)' }}
              />
              {/* Refuerzo suave de contraste para legibilidad de texto blanco */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/15 to-black/25" />
            </>
          ) : (
            <>
              <div
                className="absolute inset-0"
                style={{ backgroundColor: 'var(--subject-accent)' }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-black/10 to-black/15" />
            </>
          )}
        </div>

        {/* Enlace principal que cubre toda la columna */}
        <Link
          href={`/materias/${subj.id}`}
          aria-label={`Entrar a ${subj.name}`}
          className="absolute inset-0 z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black"
        />

        {/* Fila superior: estado y controles docentes */}
        <div className="relative z-20 flex items-start justify-between gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center gap-1.5">
            {isTodayClass && (
              <span className="inline-flex items-center rounded-full border border-white/40 bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-white backdrop-blur-xs">
                Hoy · {todayWeekday}
              </span>
            )}
            {subj.has_live_session && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest transition-colors duration-300 ${
                  isTodayClass
                    ? 'border-white/40 bg-white/20 text-white'
                    : 'border-black/20 bg-black/5 text-black group-hover:border-white/40 group-hover:bg-white/20 group-hover:text-white'
                }`}
              >
                <Radio className="h-2.5 w-2.5 animate-pulse" />
                En vivo
              </span>
            )}
            {isAssignedGroup && !isTodayClass && (
              <span className="inline-flex items-center rounded-full border border-black/15 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-widest text-black/70 transition-colors duration-300 group-hover:border-white/35 group-hover:text-white/90">
                Tu grupo
              </span>
            )}
          </div>

          {isProfessor && (
            <div className="pointer-events-auto flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openEditModal(subj);
                }}
                className={`rounded-lg p-1.5 transition-colors duration-300 ${
                  isTodayClass
                    ? 'text-white/80 hover:bg-white/20 hover:text-white'
                    : 'text-black/60 hover:bg-black/10 hover:text-black group-hover:text-white/80 group-hover:hover:bg-white/20 group-hover:hover:text-white'
                }`}
                title="Editar materia"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDeleteSubject(subj);
                }}
                className={`rounded-lg p-1.5 transition-colors duration-300 ${
                  isTodayClass
                    ? 'text-white/80 hover:bg-white/20 hover:text-white'
                    : 'text-black/60 hover:bg-black/10 hover:text-black group-hover:text-white/80 group-hover:hover:bg-white/20 group-hover:hover:text-white'
                }`}
                title="Eliminar materia"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Bloque central editorial: Semestre + Metadatos + Nombre de materia */}
        <div className="relative z-20 my-auto py-8 pointer-events-none">
          {/* ÚNICO elemento con el color configurado en estado por defecto */}
          <div
            className={`flex items-start gap-1.5 transition-colors duration-300 ${
              isTodayClass
                ? 'text-white'
                : 'text-[var(--subject-accent)] group-hover:text-white'
            }`}
          >
            <span className="text-6xl font-bold leading-none tracking-tighter xl:text-7xl">
              {semesterMeta.value}
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-2xl font-bold leading-none xl:text-3xl">
                °
              </span>
              <span className="mt-1 text-[11px] font-bold uppercase tracking-[0.14em]">
                Semestre
              </span>
            </span>
          </div>

          {/* Grupo y horario */}
          <div
            className={`mt-5 space-y-1 text-[11px] leading-relaxed transition-colors duration-300 ${
              isTodayClass
                ? 'text-white/85'
                : 'text-neutral-700 group-hover:text-white/85'
            }`}
          >
            <p className="font-mono font-semibold uppercase tracking-[0.14em]">
              Grupo {subj.group_code}
            </p>
            <p className="font-medium">
              {subj.schedule_days?.length
                ? subj.schedule_days.join(' · ')
                : 'Horario por definir'}
            </p>
            <p className="font-mono text-[11px] opacity-85">
              {formatShortTime(subj.start_time)} – {formatShortTime(subj.end_time)} h
            </p>
          </div>

          {/* Nombre de la materia */}
          <h2
            className={`mt-8 text-lg font-bold uppercase leading-snug tracking-[0.04em] transition-colors duration-300 xl:mt-10 xl:text-xl ${
              isTodayClass
                ? 'text-white'
                : 'text-black group-hover:text-white'
            }`}
          >
            {subj.name}
          </h2>
        </div>

        {/* Fila inferior: conteo de sesiones + CTA */}
        <div className="relative z-20 space-y-5 pointer-events-none">
          <p
            className={`text-xs font-medium transition-colors duration-300 ${
              isTodayClass
                ? 'text-white/85'
                : 'text-neutral-600 group-hover:text-white/85'
            }`}
          >
            {subj.sessions_count}{' '}
            {subj.sessions_count === 1
              ? 'sesión programada'
              : 'sesiones programadas'}
          </p>

          <div
            className={`flex items-center justify-between pt-1 text-xs font-semibold transition-colors duration-300 ${
              isTodayClass
                ? 'text-white'
                : 'text-black group-hover:text-white'
            }`}
          >
            <span>Entrar a sesiones</span>
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all duration-300 ${
                isTodayClass
                  ? 'border-white bg-white text-black'
                  : 'border-black/25 text-black group-hover:border-white group-hover:bg-white group-hover:text-black'
              }`}
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      </article>
    );
  }

  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white text-black lg:h-screen lg:grid-cols-5 lg:overflow-hidden">
      {/* ====================================================================
          SECCIÓN DISTAL IZQUIERDA (2 de 5 espacios en escritorio)
         ==================================================================== */}
      <aside
        className={`flex flex-col justify-between border-b border-neutral-200 bg-white px-6 py-7 sm:px-10 lg:col-span-2 lg:h-full lg:border-b-0 lg:border-r lg:border-neutral-200 lg:px-10 lg:py-9 xl:px-12 xl:py-10 ${
          isTransitioningIn
            ? `transition-[opacity,transform] duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isHoldingWhite
                  ? 'translate-y-3 opacity-0'
                  : 'translate-y-0 opacity-100'
              }`
            : ''
        }`}
      >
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
            subjects={sortedSubjects}
            activePath="/materias"
            isProfessor={isProfessor}
          />
        </div>

        {/* Parte central: Encabezado Materias y Cursos + Perfil del usuario */}
        <div className="my-8 space-y-6 lg:my-auto lg:py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
              {isProfessor
                ? 'Panel Docente · Ciclo Académico Activo'
                : `Estudiante · Grupo asignado ${user.group_code}`}
            </p>
            <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-black xl:text-4xl">
              Materias y Cursos
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-neutral-600">
              {isProfessor
                ? 'Administra tus asignaturas, semestres, fondos e identidad cromática para las sesiones en vivo.'
                : 'Ingresa a tus materias asignadas o consulta cualquier otra asignatura disponible como oyente.'}
            </p>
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
                Nueva materia
              </button>
            </div>
          )}
        </div>

        {/* Parte inferior: Cerrar sesión + paginación si hubiera >3 materias */}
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

          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                disabled={safePageIndex === 0}
                aria-label="Materias anteriores"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-neutral-300 text-black transition hover:bg-black hover:text-white disabled:opacity-30"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setPageIndex((p) => Math.min(totalPages - 1, p + 1))
                }
                disabled={safePageIndex >= totalPages - 1}
                aria-label="Siguientes materias"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-neutral-300 text-black transition hover:bg-black hover:text-white disabled:opacity-30"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ====================================================================
          3 SECCIONES DE MATERIAS (1 espacio cada una en escritorio)
         ==================================================================== */}
      {sortedSubjects.length === 0 ? (
        <section
          style={
            isTransitioningIn
              ? { transitionDelay: isRevealing ? '120ms' : '0ms' }
              : undefined
          }
          className={`flex min-h-[320px] flex-col items-center justify-center bg-white px-6 py-16 text-center lg:col-span-3 lg:h-full ${
            isTransitioningIn
              ? `transition-[opacity,transform] duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isHoldingWhite
                    ? 'translate-y-4 opacity-0'
                    : 'translate-y-0 opacity-100'
                }`
              : ''
          }`}
        >
          <BookOpen className="h-10 w-10 text-neutral-300" />
          <h2 className="mt-4 text-base font-semibold text-black">
            Aún no hay materias activas registradas
          </h2>
          <p className="mt-1.5 max-w-sm text-xs text-neutral-500">
            {isProfessor
              ? 'Crea tu primera materia asignándole semestre, grupo, horario, color y fondo.'
              : 'El profesor todavía no ha publicado materias activas en este periodo.'}
          </p>
          {isProfessor && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-6 inline-flex items-center gap-2 bg-black px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-neutral-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Crear primera materia
            </button>
          )}
        </section>
      ) : (
        <>
          {visibleSubjects.map((subj, idx) => renderSubjectColumn(subj, idx))}

          {/* Columnas vacías solo en escritorio para conservar la división de 5 secciones */}
          {Array.from({ length: emptyDesktopSlotsCount }).map((_, idx) => (
            <div
              key={`empty-slot-${idx}`}
              style={
                isTransitioningIn
                  ? {
                      transitionDelay: isRevealing
                        ? `${110 + (visibleSubjects.length + idx) * 90}ms`
                        : '0ms',
                    }
                  : undefined
              }
              className={`hidden bg-white lg:col-span-1 lg:flex lg:h-full lg:flex-col lg:items-center lg:justify-center lg:border-l lg:border-neutral-200/80 ${
                isTransitioningIn
                  ? `transition-[opacity,transform] duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isHoldingWhite
                        ? 'translate-y-4 opacity-0'
                        : 'translate-y-0 opacity-100'
                    }`
                  : ''
              }`}
            >
              {isProfessor && idx === 0 && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="group flex flex-col items-center gap-2.5 px-6 py-8 text-neutral-400 transition hover:text-black"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 transition group-hover:border-black group-hover:bg-black group-hover:text-white">
                    <Plus className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-medium uppercase tracking-widest">
                    Agregar materia
                  </span>
                </button>
              )}
            </div>
          ))}
        </>
      )}

      {/* ====================================================================
          MODAL DOCENTE PARA CREAR / EDITAR MATERIA
         ==================================================================== */}
      {modalOpen && isProfessor && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div
            style={getSubjectAccentStyle(accentColor)}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 text-black shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-black">
                  {editingSubject ? 'Editar materia' : 'Nueva materia'}
                </h2>
                <p className="text-xs text-neutral-500">
                  Configura semestre, grupo, horario, color distintivo e imagen de fondo.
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

            <form onSubmit={handleSaveSubject} className="mt-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Nombre de la materia *
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Iniciación a la fotografía"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Grupo *
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. 2414"
                    value={groupCode}
                    onChange={(e) => setGroupCode(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-black outline-none focus:border-black"
                    required
                  />
                </div>
              </div>

              {/* Semestre y URL de fondo de pantalla */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Semestre *
                  </label>
                  <select
                    value={semester}
                    onChange={(e) =>
                      setSemester(Number(e.target.value) as SubjectSemester)
                    }
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm text-black outline-none focus:border-black"
                    required
                  >
                    {SEMESTER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-neutral-700">
                    <ImageIcon className="h-3.5 w-3.5 text-neutral-500" />
                    URL de fondo de pantalla
                  </label>
                  <input
                    type="url"
                    placeholder="https://ejemplo.com/imagen.jpg"
                    value={backgroundImageUrl}
                    onChange={(e) => setBackgroundImageUrl(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-medium text-neutral-700">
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
                            ? 'border-black bg-black font-semibold text-white'
                            : 'border-neutral-300 bg-white text-neutral-600 hover:border-black hover:text-black'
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
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Hora de inicio *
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
                    Hora de término *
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

              {/* Selector de color de acento dinámico */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-medium text-neutral-700">
                    <Palette className="h-4 w-4 text-neutral-500" />
                    Color de acento de la materia
                  </label>
                  <span
                    className="font-bold text-sm"
                    style={{ color: 'var(--subject-accent)' }}
                  >
                    {getSemesterMeta(semester).value}° Semestre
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
                            ? 'ring-2 ring-black ring-offset-2 ring-offset-neutral-50'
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
                      className="h-8 w-8 cursor-pointer rounded border border-neutral-300 bg-white"
                      aria-label="Selector de color personalizado"
                    />
                    <input
                      type="text"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      maxLength={7}
                      className="w-24 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase text-black outline-none focus:border-black"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-700 transition hover:bg-neutral-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-black px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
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
