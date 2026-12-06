'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Filter,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatTimestampDateTimeMx } from '@/lib/timezone';
import { formatFullName, type UserRow } from '@/types/database';

interface StudentsManagerClientProps {
  initialStudents: UserRow[];
}

export function StudentsManagerClient({
  initialStudents,
}: StudentsManagerClientProps) {
  const [students, setStudents] = useState<UserRow[]>(initialStudents);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');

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
    <div className="space-y-6">
      {/* Encabezado y resumen */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
            <Users className="h-3.5 w-3.5" />
            Administración Docente
          </span>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Gestión de Estudiantes
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Consulta y edita nombre, número de cuenta UNAM o grupo asignado de cualquier alumno registrado.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-white/8 bg-[#11131A] px-4 py-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">
              Total registrados
            </p>
            <p className="font-mono text-xl font-semibold text-white">
              {students.length}
            </p>
          </div>
          <div className="h-8 w-px bg-white/8" />
          <div>
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">
              Grupos activos
            </p>
            <p className="font-mono text-xl font-semibold text-blue-400">
              {availableGroups.length}
            </p>
          </div>
        </div>
      </div>

      {successBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <Check className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{successBanner}</span>
        </div>
      )}

      {/* Barra de búsqueda y filtro por grupo */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/8 bg-[#11131A] p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nombre, apellidos, número de cuenta o grupo..."
            className="w-full rounded-xl border border-white/10 bg-[#0B0D13] py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 sm:w-64">
          <Filter className="h-4 w-4 shrink-0 text-zinc-500" />
          <select
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            aria-label="Filtrar por grupo"
            className="w-full rounded-xl border border-white/10 bg-[#0B0D13] px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-blue-500"
          >
            <option value="ALL">Todos los grupos ({students.length})</option>
            {availableGroups.map((group) => (
              <option key={group} value={group}>
                Grupo {group}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabla principal desktop-first */}
      <div className="overflow-hidden rounded-2xl border border-white/8 bg-[#11131A]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/8 bg-[#151823] text-xs uppercase tracking-wider text-zinc-400">
                <th className="px-5 py-3.5 font-medium">Número de cuenta</th>
                <th className="px-5 py-3.5 font-medium">Apellidos y nombre</th>
                <th className="px-5 py-3.5 font-medium">Grupo</th>
                <th className="px-5 py-3.5 font-medium">Fecha de registro</th>
                <th className="px-5 py-3.5 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-12 text-center text-sm text-zinc-500"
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
                    className="transition hover:bg-white/[0.025]"
                  >
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-sm font-medium text-blue-300">
                      {student.account_number}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-white">
                        {student.paternal_surname} {student.maternal_surname},{' '}
                        {student.first_name}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <span className="inline-flex items-center rounded-lg border border-white/12 bg-white/5 px-2.5 py-0.5 font-mono text-xs font-medium text-zinc-200">
                        {student.group_code}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-zinc-400">
                      {formatTimestampDateTimeMx(student.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(student)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181C29] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-blue-500/40 hover:bg-blue-500/15 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStudent(student)}
                          className="inline-flex items-center justify-center rounded-lg border border-white/8 bg-[#181C29] p-1.5 text-zinc-400 transition hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300"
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

      {/* Modal de edición de estudiante */}
      {editingStudent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/12 bg-[#141722] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/8 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Editar datos del estudiante
                </h2>
                <p className="text-xs text-zinc-400">
                  Modifica nombre, número de cuenta UNAM o asignación de grupo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                disabled={saving}
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Nombre(s) *
                </label>
                <input
                  type="text"
                  value={editFirstName}
                  onChange={(e) => setEditFirstName(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Apellido paterno *
                  </label>
                  <input
                    type="text"
                    value={editPaternal}
                    onChange={(e) => setEditPaternal(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Apellido materno *
                  </label>
                  <input
                    type="text"
                    value={editMaternal}
                    onChange={(e) => setEditMaternal(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-5">
                <div className="sm:col-span-3">
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Número de cuenta UNAM (9 dígitos) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editAccount}
                    onChange={(e) => setEditAccount(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Grupo *
                  </label>
                  <input
                    type="text"
                    value={editGroup}
                    onChange={(e) => setEditGroup(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 font-mono text-sm uppercase text-white outline-none focus:border-blue-500"
                    required
                  />
                </div>
              </div>

              {editError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  disabled={saving}
                  className="rounded-xl border border-white/10 bg-[#1A1E2B] px-4 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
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
