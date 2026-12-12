'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  Gift,
  History,
  Loader2,
  LogOut,
  Search,
  Users,
} from 'lucide-react';
import { NyancoinIcon } from '@/components/brand/NyancoinIcon';
import { ShiroLogo } from '@/components/brand/ShiroLogo';
import { ProfessorGiftModal } from '@/components/economy/ProfessorGiftModal';
import {
  DashboardBranchedNav,
  type NavSubjectSummary,
} from '@/components/navigation/DashboardBranchedNav';
import { useAuthTransition } from '@/components/transitions/AuthTransitionProvider';
import { formatNyancoins } from '@/lib/economy/reward';
import {
  formatFullName,
  type NyancoinTransactionKind,
  type NyancoinTransactionView,
  type ProfessorStudentBalance,
  type SessionUser,
} from '@/types/database';

interface ProfessorBankClientProps {
  user: SessionUser;
  subjects: NavSubjectSummary[];
  initialStudents: ProfessorStudentBalance[];
  initialGroups: string[];
  initialTotalCirculation: number;
  initialTransactions: NyancoinTransactionView[];
  initialNextCursor: string | null;
}

function formatMexicoDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-MX', {
      timeZone: 'America/Mexico_City',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function kindBadgeLabel(kind: NyancoinTransactionKind): string {
  switch (kind) {
    case 'quiz_reward':
      return 'Quiz en vivo';
    case 'professor_gift':
      return 'Regalo docente';
    case 'transfer_in':
      return 'Transf. recibida';
    case 'transfer_out':
      return 'Transf. enviada';
    case 'purchase':
      return 'Compra';
  }
}

function describeLedgerRow(tx: NyancoinTransactionView): string {
  const meta = tx.metadata ?? {};
  switch (tx.kind) {
    case 'quiz_reward': {
      const quizTitle =
        typeof meta.quiz_title === 'string' ? meta.quiz_title : 'Quiz en vivo';
      const subj =
        typeof meta.subject_name === 'string' ? ` · ${meta.subject_name}` : '';
      return `${quizTitle}${subj}`;
    }
    case 'professor_gift':
      return tx.note || 'Regalo del profesor';
    case 'transfer_in': {
      const from =
        typeof meta.counterparty_name === 'string'
          ? meta.counterparty_name
          : 'Compañero';
      return tx.note ? `De ${from} · "${tx.note}"` : `De ${from}`;
    }
    case 'transfer_out': {
      const to =
        typeof meta.counterparty_name === 'string'
          ? meta.counterparty_name
          : 'Compañero';
      return tx.note ? `Para ${to} · "${tx.note}"` : `Para ${to}`;
    }
    case 'purchase':
      return typeof meta.item_name === 'string'
        ? meta.item_name
        : 'Compra en tienda';
  }
}

export function ProfessorBankClient({
  user,
  subjects,
  initialStudents,
  initialGroups,
  initialTotalCirculation,
  initialTransactions,
  initialNextCursor,
}: ProfessorBankClientProps) {
  const { phase, navigateWithTransition, notifyDestinationReady } =
    useAuthTransition();
  const isHoldingWhite = phase === 'holding-white';
  const isRevealing = phase === 'revealing';
  const isTransitioningIn = isHoldingWhite || isRevealing;

  const [tab, setTab] = useState<'balances' | 'ledger'>('balances');
  const [students, setStudents] =
    useState<ProfessorStudentBalance[]>(initialStudents);
  const [groups, setGroups] = useState<string[]>(initialGroups);
  const [totalCirculation, setTotalCirculation] = useState(
    initialTotalCirculation
  );
  const [transactions, setTransactions] =
    useState<NyancoinTransactionView[]>(initialTransactions);
  const [nextCursor, setNextCursor] = useState<string | null>(
    initialNextCursor
  );

  // Filtros de saldos
  const [groupFilter, setGroupFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Filtros de movimientos
  const [kindFilter, setKindFilter] = useState('');
  const [studentLedgerFilter, setStudentLedgerFilter] = useState('');
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Modal de regalo
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [preselectedStudentId, setPreselectedStudentId] = useState<
    string | null
  >(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    notifyDestinationReady('/profesor/banco');
  }, [notifyDestinationReady]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (groupFilter && s.group_code !== groupFilter) return false;
      if (q) {
        const hay = `${s.full_name} ${s.account_number} ${s.group_code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, groupFilter, searchQuery]);

  async function refreshAll() {
    const [studRes, txRes] = await Promise.all([
      fetch('/api/profesor/economy/students'),
      fetch(
        `/api/profesor/economy/transactions?kind=${encodeURIComponent(kindFilter)}&student=${encodeURIComponent(studentLedgerFilter)}`
      ),
    ]);
    if (studRes.ok) {
      const data = (await studRes.json()) as {
        students: ProfessorStudentBalance[];
        groups: string[];
        total_circulation: number;
      };
      setStudents(data.students);
      setGroups(data.groups);
      setTotalCirculation(data.total_circulation);
    }
    if (txRes.ok) {
      const data = (await txRes.json()) as {
        transactions: NyancoinTransactionView[];
        next_cursor: string | null;
      };
      setTransactions(data.transactions);
      setNextCursor(data.next_cursor);
    }
  }

  async function applyLedgerFilters(nextKind: string, nextStudent: string) {
    setKindFilter(nextKind);
    setStudentLedgerFilter(nextStudent);
    setLoadingLedger(true);
    try {
      const res = await fetch(
        `/api/profesor/economy/transactions?kind=${encodeURIComponent(nextKind)}&student=${encodeURIComponent(nextStudent)}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          transactions: NyancoinTransactionView[];
          next_cursor: string | null;
        };
        setTransactions(data.transactions);
        setNextCursor(data.next_cursor);
      }
    } finally {
      setLoadingLedger(false);
    }
  }

  async function handleLoadMoreLedger() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(
        `/api/profesor/economy/transactions?kind=${encodeURIComponent(kindFilter)}&student=${encodeURIComponent(studentLedgerFilter)}&cursor=${encodeURIComponent(nextCursor)}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          transactions: NyancoinTransactionView[];
          next_cursor: string | null;
        };
        setTransactions((prev) => [...prev, ...data.transactions]);
        setNextCursor(data.next_cursor);
      }
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      navigateWithTransition('/');
    } catch {
      window.location.href = '/api/auth/logout';
    }
  }

  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white text-black lg:h-screen lg:grid-cols-5 lg:overflow-hidden">
      {/* Aside izquierdo (2 de 5 columnas) */}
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
        <div className="space-y-6">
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

          <DashboardBranchedNav
            subjects={subjects}
            activePath="/profesor/banco"
            isProfessor
          />
        </div>

        <div className="my-8 space-y-6 lg:my-auto lg:py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
              Panel Docente · Economía
            </p>
            <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-black xl:text-4xl">
              Banco de Nyancoins
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-neutral-600">
              Supervisa los saldos de todos tus estudiantes, audita cada
              movimiento y regala nyancoins a alumnos o grupos completos.
            </p>
          </div>

          <div className="border-t border-neutral-200 pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
              Total en circulación
            </p>
            <div className="mt-1.5 flex items-center gap-2.5">
              <span className="font-mono text-3xl font-bold tracking-tight text-black">
                {formatNyancoins(totalCirculation)}
              </span>
              <NyancoinIcon interactive aria-hidden="true" className="h-7 w-7" />
              <span className="text-xs font-medium text-neutral-500">
                nyancoins · {students.length} alumnos
              </span>
            </div>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                setPreselectedStudentId(null);
                setGiftModalOpen(true);
              }}
              className="inline-flex items-center gap-2 bg-black px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-neutral-800"
            >
              <Gift className="h-3.5 w-3.5" />
              Regalar nyancoins
            </button>
          </div>
        </div>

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
          <span className="font-mono text-[11px] text-neutral-400">
            {formatFullName(user)}
          </span>
        </div>
      </aside>

      {/* Contenido derecho (3 de 5 columnas) */}
      <main className="flex flex-col bg-white lg:col-span-3 lg:h-full lg:overflow-y-auto">
        {/* Barra de pestañas */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 px-6 py-5 sm:px-10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('balances')}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                tab === 'balances'
                  ? 'border-black bg-black text-white'
                  : 'border-neutral-200 bg-white text-neutral-600 hover:border-black hover:text-black'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Saldos ({students.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('ledger')}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                tab === 'ledger'
                  ? 'border-black bg-black text-white'
                  : 'border-neutral-200 bg-white text-neutral-600 hover:border-black hover:text-black'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Movimientos
            </button>
          </div>
        </div>

        {banner && (
          <div className="mx-6 mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 sm:mx-10">
            {banner}
          </div>
        )}

        {tab === 'balances' ? (
          <section className="flex-1 px-6 py-6 sm:px-10">
            {/* Filtros de saldos */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nombre, número de cuenta o grupo..."
                  className="w-full rounded-xl border border-neutral-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-black outline-none focus:border-black"
                />
              </div>

              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
              >
                <option value="">Todos los grupos</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    Grupo {g}
                  </option>
                ))}
              </select>
            </div>

            {filteredStudents.length === 0 ? (
              <p className="mt-10 py-10 text-center text-sm text-neutral-500">
                No se encontraron estudiantes con los filtros actuales.
              </p>
            ) : (
              <div className="mt-5 overflow-x-auto rounded-2xl border border-neutral-200">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      <th className="px-4 py-3">Estudiante</th>
                      <th className="px-4 py-3">Grupo</th>
                      <th className="px-4 py-3 text-right">Saldo</th>
                      <th className="px-4 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {filteredStudents.map((s) => (
                      <tr key={s.student_id} className="hover:bg-neutral-50/80">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-black">
                            {s.full_name}
                          </p>
                          <p className="font-mono text-[11px] text-neutral-500">
                            {s.account_number}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-neutral-700">
                          {s.group_code}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-black">
                            {formatNyancoins(s.balance)}
                            <NyancoinIcon
                              interactive={false}
                              aria-hidden="true"
                              className="h-4 w-4"
                            />
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setPreselectedStudentId(s.student_id);
                              setGiftModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black hover:bg-black hover:text-white"
                          >
                            <Gift className="h-3.5 w-3.5" />
                            Regalar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : (
          <section className="flex-1 px-6 py-6 sm:px-10">
            {/* Filtros de movimientos */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <select
                value={kindFilter}
                onChange={(e) =>
                  void applyLedgerFilters(e.target.value, studentLedgerFilter)
                }
                className="rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
              >
                <option value="">Todos los tipos</option>
                <option value="quiz_reward">Quizzes en vivo</option>
                <option value="professor_gift">Regalos del profesor</option>
                <option value="transfer_out">Transferencias enviadas</option>
                <option value="transfer_in">Transferencias recibidas</option>
                <option value="purchase">Compras</option>
              </select>

              <select
                value={studentLedgerFilter}
                onChange={(e) =>
                  void applyLedgerFilters(kindFilter, e.target.value)
                }
                className="flex-1 rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black outline-none focus:border-black"
              >
                <option value="">Todos los estudiantes</option>
                {students.map((s) => (
                  <option key={s.student_id} value={s.student_id}>
                    {s.full_name} · Grupo {s.group_code}
                  </option>
                ))}
              </select>

              {loadingLedger && (
                <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />
              )}
            </div>

            {transactions.length === 0 ? (
              <p className="mt-10 py-10 text-center text-sm text-neutral-500">
                No hay movimientos registrados para estos filtros.
              </p>
            ) : (
              <ul className="mt-5 divide-y divide-neutral-200 border-y border-neutral-200">
                {transactions.map((tx) => {
                  const isPositive = tx.amount > 0;
                  return (
                    <li
                      key={tx.id}
                      className="flex items-start justify-between gap-4 py-4"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              isPositive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {kindBadgeLabel(tx.kind)}
                          </span>
                          <span className="font-mono text-[11px] text-neutral-400">
                            {formatMexicoDateTime(tx.created_at)}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-black">
                          {tx.student_name}{' '}
                          <span className="font-mono text-xs font-normal text-neutral-500">
                            (Grupo {tx.student_group})
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-neutral-600">
                          {describeLedgerRow(tx)}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <span
                          className={`font-mono text-base font-bold ${
                            isPositive ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isPositive ? '+' : '−'}
                          {formatNyancoins(Math.abs(tx.amount))}
                        </span>
                        <span className="block text-[10px] uppercase tracking-wider text-neutral-400">
                          nyancoins
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {nextCursor && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={handleLoadMoreLedger}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-5 py-2 text-xs font-semibold text-black transition hover:border-black disabled:opacity-50"
                >
                  {loadingMore && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {loadingMore ? 'Cargando...' : 'Ver más movimientos'}
                </button>
              </div>
            )}
          </section>
        )}
      </main>

      <ProfessorGiftModal
        open={giftModalOpen}
        students={students}
        groups={groups}
        preselectedStudentId={preselectedStudentId}
        onClose={() => setGiftModalOpen(false)}
        onSuccess={(msg) => {
          setBanner(msg);
          void refreshAll();
        }}
      />
    </div>
  );
}
