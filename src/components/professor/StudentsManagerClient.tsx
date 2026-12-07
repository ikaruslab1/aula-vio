'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Filter,
  Loader2,
  LogOut,
  Pencil,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ShiroLogo } from '@/components/brand/ShiroLogo';
import {
  DashboardBranchedNav,
  type NavSubjectSummary,
} from '@/components/navigation/DashboardBranchedNav';
import { useAuthTransition } from '@/components/transitions/AuthTransitionProvider';
import { formatTimestampDateTimeMx } from '@/lib/timezone';
import {
  formatFullName,
  type SessionUser,
  type UserRow,
} from '@/types/database';

interface StudentsManagerClientProps {
  user: SessionUser;
  allSubjects: NavSubjectSummary[];
  initialStudents: UserRow[];
}

export function StudentsManagerClient({
  user,
  allSubjects,
  initialStudents,
}: StudentsManagerClientProps) {
  const { navigateWithTransition } = useAuthTransition();
  const [students, setStudents] = useState<UserRow[]>(initialStudents);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');
  const [loggingOut, setLoggingOut] = useState(false);

  // Estado modal de edición
  const [editingStudent, setEditingStudent] = useState<UserRow | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editPaternal, setEditPaternal] = useState('');
  const [editMaternal, setEditMaternal] = useState('');
  const [editAccount, setEditAccount] = useState('');
  const [editGroup, setEditGroup] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const availableGroups = useMemo(() => {
    const groups = new Set<string>();
    for (const s of students) {
      if (s.group_code) {
        groups.add(s.group_code);
      }
    }
    return Array.from(groups).sort((a, b) => a.localeCompare(b, 'es-MX'));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((student) => {
      if (selectedGroup !== 'ALL' && student.group_code !== selectedGroup) {
        return false;
      }
      if (!q) return true;

      const fullName = formatFullName(student).toLowerCase();
      return (
        fullName.includes(q) ||
        student.account_number.toLowerCase().includes(q) ||
        student.group_code.toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery, selectedGroup]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      navigateWithTransition('/');
    } catch {
      window.location.href = '/api/auth/logout';
    }
  }

  function openEditModal(student: UserRow) {
    setEditingStudent(student);
    setEditFirstName(student.first_name);
    setEditPaternal(student.paternal_surname);
    setEditMaternal(student.maternal_surname);
    setEditAccount(student.account_number);
    setEditGroup(student.group_code);
    setEditError(null);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;

    setSaving(true);
    setEditError(null);

    try {
      const res = await fetch(`/api/profesor/students/${editingStudent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: editFirstName,
          paternal_surname: editPaternal,
          maternal_surname: editMaternal,
          account_number: editAccount,
          group_code: editGroup,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || 'No se pudo actualizar el estudiante.');
        return;
      }

      const updated = data.student as UserRow;
      setStudents((prev) =>
        prev
          .map((s) => (s.id === updated.id ? updated : s))
          .sort((a, b) =>
            a.paternal_surname.localeCompare(b.paternal_surname, 'es-MX')
          )
      );
      setEditingStudent(null);
      setSuccessBanner(
        `Datos actualizados correctamente para ${formatFullName(updated)}.`
      );
      setTimeout(() => setSuccessBanner(null), 4000);
    } catch {
      setEditError('Error de red al guardar los cambios.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteStudent(student: UserRow) {
    const confirmed = window.confirm(
      `¿Eliminar el registro de ${formatFullName(student)} (${student.account_number})? Se eliminarán también sus envíos e historial asociado.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/profesor/students/${student.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setStudents((prev) => prev.filter((s) => s.id !== student.id));
        setSuccessBanner('Registro de estudiante eliminado.');
        setTimeout(() => setSuccessBanner(null), 3500);
      }
    } catch {
      // Ignorar si falla red
    }
  }

  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white text-black lg:h-screen lg:grid-cols-6 lg:overflow-hidden">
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
            activePath="/profesor/estudiantes"
            isProfessor={true}
          />
        </div>

        {/* Parte central: Encabezado + Resumen + Perfil del docente */}
        <div className="my-8 space-y-6 lg:my-auto lg:py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-black">
                Herramientas docentes
              </span>
              <span className="text-neutral-300">·</span>
              <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
                Padrón
              </span>
            </div>

            <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-black xl:text-4xl">
              Gestión de Estudiantes
            </h1>

            <p className="mt-3 text-xs leading-relaxed text-neutral-600">
              Consulta y edita nombre, número de cuenta UNAM o grupo asignado de
              cualquier alumno registrado.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-neutral-200 pt-4">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
                  Total registrados
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-tight text-black">
                  {students.length}
                </p>
              </div>
              <div className="border-l border-neutral-200 pl-4">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
                  Grupos activos
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-tight text-black">
                  {availableGroups.length}
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-neutral-200 pt-4">
            <p className="font-mono text-xs text-neutral-500">
              Docente · {user.account_number}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-black">
              {formatFullName(user)}
            </p>
          </div>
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
          ÁREA DERECHA DE GESTIÓN (4 de 6 espacios en escritorio)
         ==================================================================== */}
      <main className="flex flex-col bg-white px-6 py-8 sm:px-8 lg:col-span-4 lg:h-full lg:overflow-y-auto lg:px-10 lg:py-10 xl:px-12 xl:py-12">
        <div className="space-y-6">
          {successBanner && (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{successBanner}</span>
            </div>
          )}

          {/* Barra de búsqueda y filtro por grupo */}
          <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, apellidos, número de cuenta o grupo..."
                className="w-full rounded-xl border border-neutral-300 bg-white py-2.5 pl-10 pr-4 text-sm text-black placeholder-neutral-400 outline-none transition focus:border-black"
              />
            </div>

            <div className="flex items-center gap-2 sm:w-64">
              <Filter className="h-4 w-4 shrink-0 text-neutral-400" />
              <select
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                aria-label="Filtrar por grupo"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none transition focus:border-black"
              >
                <option value="ALL">
                  Todos los grupos ({students.length})
                </option>
                {availableGroups.map((group) => (
                  <option key={group} value={group}>
                    Grupo {group}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Indicador de resultados */}
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Users className="h-3.5 w-3.5 text-neutral-400" />
              Mostrando {filteredStudents.length} de {students.length}{' '}
              {students.length === 1 ? 'estudiante' : 'estudiantes'}
            </span>
            {(searchQuery.trim() !== '' || selectedGroup !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedGroup('ALL');
                }}
                className="font-medium text-neutral-600 underline underline-offset-2 transition hover:text-black"
              >
                Limpiar búsqueda
              </button>
            )}
          </div>

          {/* Tabla principal desktop-first */}
          <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-[0.12em] text-neutral-500">
                    <th className="px-5 py-3.5 font-semibold">
                      Número de cuenta
                    </th>
                    <th className="px-5 py-3.5 font-semibold">
                      Apellidos y nombre
                    </th>
                    <th className="px-5 py-3.5 font-semibold">Grupo</th>
                    <th className="px-5 py-3.5 font-semibold">
                      Fecha de registro
                    </th>
                    <th className="px-5 py-3.5 text-right font-semibold">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-5 py-16 text-center text-sm text-neutral-500"
                      >
                        {students.length === 0
                          ? 'Todavía no hay estudiantes registrados en la plataforma.'
                          : 'No se encontraron estudiantes con los criterios de búsqueda seleccionados.'}
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((student) => (
                      <tr
                        key={student.id}
                        className="transition hover:bg-neutral-50/80"
                      >
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-semibold text-black">
                          {student.account_number}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-black">
                            {student.paternal_surname}{' '}
                            {student.maternal_surname}, {student.first_name}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <span className="inline-flex items-center rounded-lg border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 font-mono text-xs font-medium text-neutral-800">
                            {student.group_code}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-xs text-neutral-500">
                          {formatTimestampDateTimeMx(student.created_at)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(student)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 transition hover:border-black hover:bg-black hover:text-white"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(student)}
                              className="inline-flex items-center justify-center rounded-lg border border-neutral-200 bg-white p-1.5 text-neutral-500 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600"
                              title="Eliminar estudiante"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>

      {/* ====================================================================
          MODAL DOCENTE DE EDICIÓN DE ESTUDIANTE
         ==================================================================== */}
      {editingStudent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white p-6 text-black shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-black">
                  Editar datos del estudiante
                </h2>
                <p className="text-xs text-neutral-500">
                  Modifica nombre, número de cuenta UNAM o asignación de grupo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                disabled={saving}
                className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                  Nombre(s) *
                </label>
                <input
                  type="text"
                  value={editFirstName}
                  onChange={(e) => setEditFirstName(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Apellido paterno *
                  </label>
                  <input
                    type="text"
                    value={editPaternal}
                    onChange={(e) => setEditPaternal(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Apellido materno *
                  </label>
                  <input
                    type="text"
                    value={editMaternal}
                    onChange={(e) => setEditMaternal(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-5">
                <div className="sm:col-span-3">
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Número de cuenta UNAM (9 dígitos) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editAccount}
                    onChange={(e) => setEditAccount(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-black outline-none focus:border-black"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Grupo *
                  </label>
                  <input
                    type="text"
                    value={editGroup}
                    onChange={(e) => setEditGroup(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-black outline-none focus:border-black"
                    required
                  />
                </div>
              </div>

              {editError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 border-t border-neutral-200 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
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
                      Guardando...
                    </>
                  ) : (
                    'Guardar cambios'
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
