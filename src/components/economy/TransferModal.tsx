'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Search,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import { NyancoinIcon } from '@/components/brand/NyancoinIcon';
import { formatNyancoins, MAX_TRANSFER_NOTE_LENGTH } from '@/lib/economy/reward';
import type { RecipientCandidate } from '@/types/database';

interface TransferModalProps {
  open: boolean;
  currentBalance: number;
  onClose: () => void;
  onSuccess: (newBalance: number) => void;
}

export function TransferModal({
  open,
  currentBalance,
  onClose,
  onSuccess,
}: TransferModalProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<RecipientCandidate[]>([]);
  const [selected, setSelected] = useState<RecipientCandidate | null>(null);
  const [amountStr, setAmountStr] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setResults([]);
    setSelected(null);
    setAmountStr('');
    setNote('');
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open || selected) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/economy/recipients?q=${encodeURIComponent(trimmed)}`
        );
        const data = (await res.json()) as {
          recipients?: RecipientCandidate[];
        };
        if (!cancelled) {
          setResults(data.recipients ?? []);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, selected]);

  if (!open) return null;

  const parsedAmount = Number(amountStr);
  const isValidAmount =
    Number.isInteger(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount <= currentBalance;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!selected) {
      setError('Busca y selecciona al estudiante destinatario.');
      return;
    }
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setError('Ingresa un monto entero mayor a 0.');
      return;
    }
    if (parsedAmount > currentBalance) {
      setError('No tienes saldo suficiente para esta transferencia.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/economy/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to_student_id: selected.id,
          amount: parsedAmount,
          note: note.trim() || null,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        balance?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'No se pudo completar la transferencia.');
        return;
      }
      onSuccess(data.balance ?? Math.max(0, currentBalance - parsedAmount));
      onClose();
    } catch {
      setError('Error de red al enviar la transferencia.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Transferir nyancoins"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 text-black shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
          <div className="flex items-center gap-2.5">
            <NyancoinIcon interactive aria-hidden="true" className="h-7 w-7" />
            <div>
              <h2 className="text-lg font-semibold text-black">
                Transferir nyancoins
              </h2>
              <p className="text-xs text-neutral-500">
                Saldo disponible:{' '}
                <span className="font-mono font-semibold text-black">
                  {formatNyancoins(currentBalance)} nyancoins
                </span>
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
          {/* Buscador privado de estudiante (solo nombre y grupo, sin número de cuenta) */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-700">
              Destinatario *
            </label>

            {selected ? (
              <div className="flex items-center justify-between rounded-xl border border-black bg-neutral-50 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-black">
                      {selected.full_name}
                    </p>
                    <p className="font-mono text-[11px] text-neutral-500">
                      Grupo {selected.group_code}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setQuery('');
                    setResults([]);
                  }}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-200 hover:text-black"
                >
                  Cambiar
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar compañero por nombre o apellidos..."
                    className="w-full rounded-xl border border-neutral-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-black outline-none focus:border-black"
                    autoFocus
                  />
                  {searching && (
                    <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-neutral-400" />
                  )}
                </div>

                {query.trim().length >= 2 && !searching && results.length === 0 && (
                  <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-500">
                    No se encontraron estudiantes con ese nombre.
                  </p>
                )}

                {results.length > 0 && (
                  <ul className="max-h-48 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200 bg-white">
                    {results.map((cand) => (
                      <li key={cand.id}>
                        <button
                          type="button"
                          onClick={() => setSelected(cand)}
                          className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-neutral-50"
                        >
                          <span className="truncate text-sm font-medium text-black">
                            {cand.full_name}
                          </span>
                          <span className="shrink-0 rounded-full border border-neutral-200 px-2 py-0.5 font-mono text-[11px] text-neutral-600">
                            Grupo {cand.group_code}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Monto */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-neutral-700">
                Cantidad de nyancoins *
              </label>
              {currentBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountStr(String(currentBalance))}
                  className="font-mono text-[11px] font-medium text-neutral-500 underline hover:text-black"
                >
                  Usar máximo ({formatNyancoins(currentBalance)})
                </button>
              )}
            </div>
            <input
              type="number"
              min={1}
              max={currentBalance}
              step={1}
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="Ej. 20"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-black outline-none focus:border-black"
              required
            />
            {amountStr && parsedAmount > currentBalance && (
              <p className="mt-1 text-xs text-rose-600">
                El monto supera tu saldo disponible.
              </p>
            )}
          </div>

          {/* Nota opcional */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-neutral-700">
                Nota (opcional)
              </label>
              <span className="font-mono text-[11px] text-neutral-400">
                {note.length}/{MAX_TRANSFER_NOTE_LENGTH}
              </span>
            </div>
            <input
              type="text"
              maxLength={MAX_TRANSFER_NOTE_LENGTH}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. ¡Gracias por compartir los apuntes!"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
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
              disabled={submitting || !selected || !isValidAmount}
              className="inline-flex items-center gap-2 bg-black px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-neutral-800 disabled:opacity-40"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Confirmar envío
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
