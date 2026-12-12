'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Gift,
  Loader2,
  LogOut,
  Send,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { NyancoinIcon } from '@/components/brand/NyancoinIcon';
import { ShiroLogo } from '@/components/brand/ShiroLogo';
import { TransferModal } from '@/components/economy/TransferModal';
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
  type NyancoinWalletPageData,
  type SessionUser,
} from '@/types/database';

interface StudentBankClientProps {
  user: SessionUser;
  subjects: NavSubjectSummary[];
  initialWallet: NyancoinWalletPageData;
}

type CategoryFilter = 'all' | 'quiz_reward' | 'gifts' | 'transfers';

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

function describeTransaction(tx: NyancoinTransactionView): {
  categoryLabel: string;
  title: string;
  subtitle: string | null;
  isPositive: boolean;
} {
  const meta = tx.metadata ?? {};
  const isPositive = tx.amount > 0;

  switch (tx.kind) {
    case 'quiz_reward': {
      const quizTitle =
        typeof meta.quiz_title === 'string' ? meta.quiz_title : 'Quiz en vivo';
      const subjectName =
        typeof meta.subject_name === 'string' ? meta.subject_name : '';
      const correct = Number(meta.correct_count) || 0;
      const partial = Number(meta.partial_count) || 0;
      const parts: string[] = [];
      if (correct > 0) parts.push(`${correct} ${correct === 1 ? 'correcta' : 'correctas'}`);
      if (partial > 0) parts.push(`${partial} ${partial === 1 ? 'parcial' : 'parciales'}`);
      return {
        categoryLabel: 'Quiz en vivo',
        title: subjectName ? `${quizTitle} · ${subjectName}` : quizTitle,
        subtitle: parts.length > 0 ? parts.join(' · ') : null,
        isPositive: true,
      };
    }
    case 'professor_gift': {
      return {
        categoryLabel: 'Regalo del profesor',
        title: tx.note || 'Reconocimiento docente',
        subtitle:
          typeof meta.professor_name === 'string'
            ? `De ${meta.professor_name}`
            : 'Profesor titular',
        isPositive: true,
      };
    }
    case 'transfer_in': {
      const fromName =
        typeof meta.counterparty_name === 'string'
          ? meta.counterparty_name
          : 'Compañero';
      const fromGroup =
        typeof meta.counterparty_group === 'string'
          ? `Grupo ${meta.counterparty_group}`
          : '';
      return {
        categoryLabel: 'Transferencia recibida',
        title: `De ${fromName}`,
        subtitle: [fromGroup, tx.note ? `"${tx.note}"` : '']
          .filter(Boolean)
          .join(' · ') || null,
        isPositive: true,
      };
    }
    case 'transfer_out': {
      const toName =
        typeof meta.counterparty_name === 'string'
          ? meta.counterparty_name
          : 'Compañero';
      const toGroup =
        typeof meta.counterparty_group === 'string'
          ? `Grupo ${meta.counterparty_group}`
          : '';
      return {
        categoryLabel: 'Transferencia enviada',
        title: `Para ${toName}`,
        subtitle: [toGroup, tx.note ? `"${tx.note}"` : '']
          .filter(Boolean)
          .join(' · ') || null,
        isPositive: false,
      };
    }
    case 'purchase': {
      const itemName =
        typeof meta.item_name === 'string' ? meta.item_name : 'Cosmético';
      return {
        categoryLabel: 'Compra en tienda',
        title: itemName,
        subtitle: tx.note,
        isPositive: false,
      };
    }
  }
}

function TransactionIcon({ kind }: { kind: NyancoinTransactionKind }) {
  switch (kind) {
    case 'quiz_reward':
      return <Trophy className="h-4 w-4 text-emerald-600" />;
    case 'professor_gift':
      return <Gift className="h-4 w-4 text-emerald-600" />;
    case 'transfer_in':
      return <ArrowDownLeft className="h-4 w-4 text-emerald-600" />;
    case 'transfer_out':
      return <ArrowUpRight className="h-4 w-4 text-rose-600" />;
    case 'purchase':
      return <Sparkles className="h-4 w-4 text-rose-600" />;
  }
}

export function StudentBankClient({
  user,
  subjects,
  initialWallet,
}: StudentBankClientProps) {
  const { phase, navigateWithTransition, notifyDestinationReady } =
    useAuthTransition();
  const isHoldingWhite = phase === 'holding-white';
  const isRevealing = phase === 'revealing';
  const isTransitioningIn = isHoldingWhite || isRevealing;

  const [wallet, setWallet] = useState<NyancoinWalletPageData>(initialWallet);
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    notifyDestinationReady('/banco');
  }, [notifyDestinationReady]);

  async function refreshWallet() {
    setRefreshing(true);
    try {
      const res = await fetch('/api/economy/wallet');
      if (res.ok) {
        const next = (await res.json()) as NyancoinWalletPageData;
        setWallet(next);
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleLoadMore() {
    if (!wallet.next_cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(
        `/api/economy/wallet?cursor=${encodeURIComponent(wallet.next_cursor)}`
      );
      if (res.ok) {
        const next = (await res.json()) as NyancoinWalletPageData;
        setWallet((prev) => ({
          balance: next.balance,
          totals: next.totals,
          transactions: [...prev.transactions, ...next.transactions],
          next_cursor: next.next_cursor,
        }));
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

  const visibleTransactions = wallet.transactions.filter((tx) => {
    if (filter === 'all') return true;
    if (filter === 'quiz_reward') return tx.kind === 'quiz_reward';
    if (filter === 'gifts')
      return tx.kind === 'professor_gift' || tx.kind === 'transfer_in';
    if (filter === 'transfers')
      return tx.kind === 'transfer_out' || tx.kind === 'transfer_in';
    return true;
  });

  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white text-black lg:h-screen lg:grid-cols-5 lg:overflow-hidden">
      {/* Aside izquierdo (2 de 5 columnas, idéntico a Materias) */}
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
            subjects={subjects}
            activePath="/banco"
            isProfessor={false}
          />
        </div>

        <div className="my-8 space-y-6 lg:my-auto lg:py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
              Estudiante · Grupo {user.group_code}
            </p>
            <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-black xl:text-4xl">
              Banco de Nyancoins
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-neutral-600">
              Consulta tus nyancoins ganadas en quizzes en vivo, revisa tus
              movimientos y regala monedas a tus compañeros.
            </p>
          </div>

          <div className="border-t border-neutral-200 pt-4">
            <p className="font-mono text-xs text-neutral-500">
              Grupo {user.group_code} · {user.account_number}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-black">
              {formatFullName(user)}
            </p>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setTransferOpen(true)}
              disabled={wallet.balance <= 0}
              className="inline-flex items-center gap-2 bg-black px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-neutral-800 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Transferir nyancoins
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
        </div>
      </aside>

      {/* Contenido derecho (3 de 5 columnas) */}
      <main className="flex flex-col bg-white lg:col-span-3 lg:h-full lg:overflow-y-auto">
        {/* Bloque de saldo editorial */}
        <section className="border-b border-neutral-200 px-6 py-8 sm:px-10 lg:px-12 lg:py-10">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
                Saldo disponible
              </p>
              <div className="mt-3 flex items-center gap-4">
                <span className="text-6xl font-bold leading-none tracking-tighter text-black xl:text-7xl">
                  {formatNyancoins(wallet.balance)}
                </span>
                <div className="flex flex-col items-start gap-1">
                  <NyancoinIcon
                    interactive
                    className="h-11 w-11"
                    title="Nyancoins"
                  />
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-500">
                    nyancoins
                  </span>
                </div>
              </div>
            </div>

            {refreshing && (
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-neutral-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Actualizando...
              </span>
            )}
          </div>

          {/* Totales por categoría */}
          <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Ganado en quizzes
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-600">
                +{formatNyancoins(wallet.totals.quiz_earned)}
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Regalos recibidos
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-600">
                +{formatNyancoins(wallet.totals.gifts_received)}
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Transferencias enviadas
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-rose-600">
                −{formatNyancoins(wallet.totals.transfers_sent)}
              </p>
            </div>
          </div>

          {successBanner && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              {successBanner}
            </div>
          )}
        </section>

        {/* Historial de movimientos */}
        <section className="flex-1 px-6 py-7 sm:px-10 lg:px-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-neutral-500">
              Historial de movimientos
            </h2>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'quiz_reward', label: 'Quizzes' },
                  { id: 'gifts', label: 'Regalos' },
                  { id: 'transfers', label: 'Transferencias' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                    filter === tab.id
                      ? 'border-black bg-black text-white'
                      : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400 hover:text-black'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {visibleTransactions.length === 0 ? (
            <div className="mt-10 flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 py-14 text-center">
              <NyancoinIcon
                interactive
                aria-hidden="true"
                className="h-12 w-12 opacity-60"
              />
              <p className="mt-4 text-sm font-semibold text-black">
                Aún no hay movimientos en esta categoría
              </p>
              <p className="mt-1 max-w-xs text-xs text-neutral-500">
                Participa en los quizzes en vivo de tus clases para empezar a
                acumular nyancoins.
              </p>
            </div>
          ) : (
            <ul className="mt-5 divide-y divide-neutral-200 border-y border-neutral-200">
              {visibleTransactions.map((tx) => {
                const desc = describeTransaction(tx);
                return (
                  <li
                    key={tx.id}
                    className="flex items-start justify-between gap-4 py-4"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                          desc.isPositive
                            ? 'border-emerald-200 bg-emerald-50'
                            : 'border-rose-200 bg-rose-50'
                        }`}
                      >
                        <TransactionIcon kind={tx.kind} />
                      </span>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              desc.isPositive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {desc.categoryLabel}
                          </span>
                          <span className="font-mono text-[11px] text-neutral-400">
                            {formatMexicoDateTime(tx.created_at)}
                          </span>
                        </div>

                        <p className="mt-1 truncate text-sm font-semibold text-black">
                          {desc.title}
                        </p>
                        {desc.subtitle && (
                          <p className="mt-0.5 text-xs text-neutral-500">
                            {desc.subtitle}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <span
                        className={`font-mono text-base font-bold ${
                          desc.isPositive ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {desc.isPositive ? '+' : '−'}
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

          {wallet.next_cursor && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-5 py-2 text-xs font-semibold text-black transition hover:border-black disabled:opacity-50"
              >
                {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {loadingMore ? 'Cargando...' : 'Ver más movimientos'}
              </button>
            </div>
          )}
        </section>
      </main>

      <TransferModal
        open={transferOpen}
        currentBalance={wallet.balance}
        onClose={() => setTransferOpen(false)}
        onSuccess={() => {
          setSuccessBanner('¡Transferencia realizada con éxito!');
          void refreshWallet();
        }}
      />
    </div>
  );
}
