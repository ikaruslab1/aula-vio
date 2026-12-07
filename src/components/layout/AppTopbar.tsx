'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  LogOut,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ShiroLogo } from '@/components/brand/ShiroLogo';
import { useAuthTransition } from '@/components/transitions/AuthTransitionProvider';
import { formatFullName, type SessionUser } from '@/types/database';

interface AppTopbarProps {
  user: SessionUser;
}

export function AppTopbar({ user }: AppTopbarProps) {
  const pathname = usePathname();
  const { navigateWithTransition } = useAuthTransition();
  const [loggingOut, setLoggingOut] = useState(false);

  const isProfessor = user.role === 'professor';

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
    <header className="sticky top-0 z-40 border-b border-white/8 bg-[#090A0F]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/materias"
            className="group flex items-center gap-2.5 text-sm font-semibold tracking-tight text-white transition hover:opacity-90"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-zinc-950">
              <ShiroLogo className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-sm font-semibold tracking-tight text-white">
                Shiro-03
              </span>
              <span className="hidden text-[11px] font-normal text-zinc-400 sm:block">
                Aula interactiva en tiempo real
              </span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            <Link
              href="/materias"
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                pathname.startsWith('/materias')
                  ? 'bg-white/10 text-white'
                  : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              Materias
            </Link>

            {isProfessor && (
              <>
                <Link
                  href="/profesor/estudiantes"
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    pathname.startsWith('/profesor/estudiantes')
                      ? 'bg-white/10 text-white'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                  }`}
                >
                  <Users className="h-4 w-4" />
                  Gestión de estudiantes
                </Link>

                <Link
                  href="/profesor/reportes"
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    pathname.startsWith('/profesor/reportes')
                      ? 'bg-white/10 text-white'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                  }`}
                >
                  <BarChart3 className="h-4 w-4" />
                  Historial y calificaciones
                </Link>
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2.5 rounded-xl border border-white/8 bg-[#11131A] px-3 py-1.5 sm:flex">
            {isProfessor ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-medium text-amber-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Docente · {user.account_number}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md bg-white/8 px-2 py-0.5 font-mono text-xs text-zinc-300">
                Grupo {user.group_code} · {user.account_number}
              </span>
            )}
            <span className="max-w-[200px] truncate text-xs font-medium text-zinc-200">
              {formatFullName(user)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#141722] px-3.5 py-2 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-200 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{loggingOut ? 'Saliendo...' : 'Cerrar sesión'}</span>
          </button>
        </div>
      </div>

      {/* Navegación secundaria compacta en pantallas pequeñas para docente */}
      {isProfessor && (
        <div className="flex items-center gap-1 overflow-x-auto border-t border-white/6 px-4 py-2 md:hidden">
          <Link
            href="/materias"
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
              pathname.startsWith('/materias')
                ? 'bg-white/10 text-white'
                : 'text-zinc-400'
            }`}
          >
            Materias
          </Link>
          <Link
            href="/profesor/estudiantes"
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
              pathname.startsWith('/profesor/estudiantes')
                ? 'bg-white/10 text-white'
                : 'text-zinc-400'
            }`}
          >
            Gestión de estudiantes
          </Link>
          <Link
            href="/profesor/reportes"
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
              pathname.startsWith('/profesor/reportes')
                ? 'bg-white/10 text-white'
                : 'text-zinc-400'
            }`}
          >
            Historial y calificaciones
          </Link>
        </div>
      )}
    </header>
  );
}
