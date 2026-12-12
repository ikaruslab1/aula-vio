'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Gift, Loader2, Users, User, X } from 'lucide-react';
import { NyancoinIcon } from '@/components/brand/NyancoinIcon';
import {
  formatNyancoins,
  MAX_GIFT_NOTE_LENGTH,
  MAX_PROFESSOR_GIFT_AMOUNT,
} from '@/lib/economy/reward';
import type { ProfessorStudentBalance } from '@/types/database';

interface ProfessorGiftModalProps {
  open: boolean;
  students: ProfessorStudentBalance[];
  groups: string[];
  preselectedStudentId?: string | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function ProfessorGiftModal({
  open,
  students,
  groups,
  preselectedStudentId,
  onClose,
  onSuccess,
}: ProfessorGiftModalProps) {
  const [mode, setMode] = useState<'student' | 'group'>('student');
  const [studentId, setStudentId] = useState('');
  const [studentFilter, setStudentFilter] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [amountStr, setAmountStr] = useState('20');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (preselectedStudentId) {
      setMode('student');
      setStudentId(preselectedStudentId);
    } else {
      setMode('student');
      setStudentId(students[0]?.student_id ?? '');
    }
    setGroupCode(groups[0] ?? '');
    setStudentFilter('');
    setAmountStr('20');
    setNote('');
    setError(null);
  }, [open, preselectedStudentId, students, groups]);

  const filteredStudents = useMemo(() => {
    const q = studentFilter.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) =>
      `${s.full_name} ${s.account_number} ${s.group_code}`
        .toLowerCase()
        .includes(q)
    );
  }, [students, studentFilter]);

  const groupStudentCount = useMemo(() => {
    if (!groupCode) return 0;
    return students.filter((s) => s.group_code === groupCode).length;
  }, [students, groupCode]);

  if (!open) return null;

  const parsedAmount = Number(amountStr);
  const isValidAmount =
    Number.isInteger(parsedAmount) &&
    parsedAmount >= 1 &&
    parsedAmount <= MAX_PROFESSOR_GIFT_AMOUNT;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isValidAmount) {
      setError(
        `Ingresa un monto entero entre 1 y ${formatNyancoins(MAX_PROFESSOR_GIFT_AMOUNT)}.`
      );
      return;
    }

    if (!note.trim()) {
      setError('La nota o motivo es obligatorio para regalar nyancoins.');
      return;
    }

    if (mode === 'student' && !studentId) {
      setError('Selecciona un estudiante destinatario.');
      return;
    }
    if (mode === 'group' && !groupCode) {
      setError('Selecciona un grupo destinatario.');
      return;
    }

    setSubmitting(true);
    try {
      const payload =
        mode === 'group'
          ? { group_code: groupCode, amount: parsedAmount, note: note.trim() }
          : {
              student_ids: [studentId],
              amount: parsedAmount,
              note: note.trim(),
            };

      const res = await fetch('/api/profesor/economy/gift', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        gifted_count?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'No se pudo entregar el regalo.');
        return;
      }

      const count = data.gifted_count ?? 1;
      onSuccess(
        count === 1
          ? `Se regalaron +${formatNyancoins(parsedAmount)} nyancoins al estudiante.`
          : `Se regalaron +${formatNyancoins(parsedAmount)} nyancoins a ${count} estudiantes del grupo ${groupCode}.`
      );
      onClose();
    } catch {
      setError('Error de red al regalar nyancoins.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Regalar nyancoins"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 text-black shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
          <div className="flex items-center gap-2.5">
            <NyancoinIcon interactive aria-hidden="true" className="h-7 w-7" />
            <div>
              <h2 className="text-lg font-semibold text-black">
                Regalar nyancoins
              </h2>
              <p className="text-xs text-neutral-500">
                Acredita monedas directamente a un alumno o a un grupo completo.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-black"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Selector de destino: estudiante o grupo */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-1">
            <button
              type="button"
              onClick={() => setMode('student')}
              className={`inline-flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'student'
                  ? 'bg-black text-white'
                  : 'text-neutral-600 hover:text-black'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              Estudiante
            </button>
            <button
              type="button"
              onClick={() => setMode('group')}
              className={`inline-flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'group'
                  ? 'bg-black text-white'
                  : 'text-neutral-600 hover:text-black'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Grupo completo
            </button>
          </div>

          {mode === 'student' ? (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-neutral-700">
                Estudiante *
              </label>
              <input
                type="text"
                value={studentFilter}
                onChange={(e) => setStudentFilter(e.target.value)}
                placeholder="Filtrar por nombre, cuenta o grupo..."
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-xs text-black outline-none focus:border-black"
              />
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
                required
              >
                <option value="">Selecciona un estudiante...</option>
                {filteredStudents.map((s) => (
                  <option key={s.student_id} value={s.student_id}>
                    {s.full_name} · Grupo {s.group_code} ({s.account_number})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                Grupo registrado *
              </label>
              <select
                value={groupCode}
                onChange={(e) => setGroupCode(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
                required
              >
                <option value="">Selecciona un grupo...</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    Grupo {g}
                  </option>
                ))}
              </select>
              {groupCode && (
                <p className="mt-1.5 text-xs text-neutral-500">
                  Recibirán el regalo{' '}
                  <span className="font-mono font-semibold text-black">
                    {groupStudentCount}{' '}
                    {groupStudentCount === 1 ? 'estudiante' : 'estudiantes'}
                  </span>
                  {isValidAmount && groupStudentCount > 0 && (
                    <>
                      {' '}
                      (total a emitir:{' '}
                      <span className="font-mono font-semibold text-emerald-700">
                        +{formatNyancoins(parsedAmount * groupStudentCount)}
                      </span>{' '}
                      nyancoins)
                    </>
                  )}
                  .
                </p>
              )}
            </div>
          )}

          {/* Monto */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-700">
              Nyancoins por estudiante *
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={1}
                max={MAX_PROFESSOR_GIFT_AMOUNT}
                step={1}
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-32 rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-black outline-none focus:border-black"
                required
              />
              {[10, 20, 50, 100].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountStr(String(preset))}
                  className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs transition ${
                    parsedAmount === preset
                      ? 'border-black bg-black text-white'
                      : 'border-neutral-200 text-neutral-600 hover:border-black hover:text-black'
                  }`}
                >
                  +{preset}
                </button>
              ))}
            </div>
          </div>

          {/* Nota obligatoria */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-neutral-700">
                Motivo / nota (obligatoria) *
              </label>
              <span className="font-mono text-[11px] text-neutral-400">
                {note.length}/{MAX_GIFT_NOTE_LENGTH}
              </span>
            </div>
            <input
              type="text"
              maxLength={MAX_GIFT_NOTE_LENGTH}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Excelente exposición en clase"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
              required
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-neutral-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !isValidAmount || !note.trim()}
              className="inline-flex items-center gap-2 bg-black px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-neutral-800 disabled:opacity-40"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Gift className="h-3.5 w-3.5" />
                  Entregar regalo
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
