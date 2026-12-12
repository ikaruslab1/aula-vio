'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';

export type AuthTransitionPhase =
  | 'idle'
  | 'fading-out'
  | 'holding-white'
  | 'revealing';

interface AuthTransitionContextValue {
  phase: AuthTransitionPhase;
  startAuthTransition: (targetPath: string) => void;
  navigateWithTransition: (targetPath: string) => void;
  notifyDestinationReady: (routePath: string) => void;
  registerLoading: () => () => void;
}

const FADE_OUT_MS = 140;
const WHITE_HOLD_MS = 0;
const RELOAD_WHITE_HOLD_MS = 40;
const REVEAL_MS = 220;
const SAFETY_TIMEOUT_MS = 6000;

const REDUCED_FADE_OUT_MS = 0;
const REDUCED_WHITE_HOLD_MS = 0;
const REDUCED_REVEAL_MS = 80;

const AuthTransitionContext = createContext<AuthTransitionContextValue>({
  phase: 'idle',
  startAuthTransition: () => {},
  navigateWithTransition: () => {},
  notifyDestinationReady: () => {},
  registerLoading: () => () => {},
});

export function useAuthTransition() {
  return useContext(AuthTransitionContext);
}

/**
 * Componente ligero para colocar dentro de cada `loading.tsx`.
 * Indica al proveedor global que la nueva vista aún está cargando para
 * mantener la pantalla en blanco puro hasta que la página real se monte.
 */
export function RouteLoadingSentinel() {
  const { registerLoading } = useAuthTransition();

  useEffect(() => {
    return registerLoading();
  }, [registerLoading]);

  return null;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function AuthTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  // Inicia en 'holding-white' desde SSR para que cualquier recarga (F5)
  // arranque directamente en blanco puro sin parpadeo del contenido previo.
  const [phase, setPhase] = useState<AuthTransitionPhase>('holding-white');
  const phaseRef = useRef<AuthTransitionPhase>('holding-white');
  phaseRef.current = phase;

  const targetPathRef = useRef<string | null>(null);
  const originPathnameRef = useRef<string>(pathname);
  const minHoldElapsedRef = useRef(false);
  const routeChangedRef = useRef(true); // En recarga inicial la ruta ya está cargada
  const activeLoadingCountRef = useRef(0);
  const revealingStartedRef = useRef(false);
  const reducedMotionRef = useRef(false);

  const fadeTimerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (raf1Ref.current !== null) {
      window.cancelAnimationFrame(raf1Ref.current);
      raf1Ref.current = null;
    }
    if (raf2Ref.current !== null) {
      window.cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }
  }, []);

  const triggerReveal = useCallback(() => {
    if (revealingStartedRef.current) return;
    revealingStartedRef.current = true;

    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }

    const revealMs = reducedMotionRef.current ? REDUCED_REVEAL_MS : REVEAL_MS;

    // Esperar dos frames para que la vista destino pinte su estado inicial antes de revelar
    raf1Ref.current = window.requestAnimationFrame(() => {
      raf2Ref.current = window.requestAnimationFrame(() => {
        phaseRef.current = 'revealing';
        setPhase('revealing');
        revealTimerRef.current = window.setTimeout(() => {
          targetPathRef.current = null;
          minHoldElapsedRef.current = false;
          routeChangedRef.current = false;
          revealingStartedRef.current = false;
          phaseRef.current = 'idle';
          setPhase('idle');
        }, revealMs);
      });
    });
  }, []);

  const maybeReveal = useCallback(() => {
    if (
      phaseRef.current === 'holding-white' &&
      minHoldElapsedRef.current &&
      routeChangedRef.current &&
      activeLoadingCountRef.current === 0
    ) {
      triggerReveal();
    }
  }, [triggerReveal]);

  // Transición inicial al cargar o recargar cualquier vista
  useEffect(() => {
    const reduced = prefersReducedMotion();
    reducedMotionRef.current = reduced;
    const initialHoldMs = reduced ? REDUCED_WHITE_HOLD_MS : RELOAD_WHITE_HOLD_MS;

    holdTimerRef.current = window.setTimeout(() => {
      minHoldElapsedRef.current = true;
      maybeReveal();
    }, initialHoldMs);

    safetyTimerRef.current = window.setTimeout(() => {
      activeLoadingCountRef.current = 0;
      minHoldElapsedRef.current = true;
      routeChangedRef.current = true;
      triggerReveal();
    }, SAFETY_TIMEOUT_MS);

    return () => clearTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startAuthTransition = useCallback(
    (targetPath: string) => {
      if (
        phaseRef.current === 'fading-out' ||
        phaseRef.current === 'holding-white'
      ) {
        return;
      }

      const resolvedUrl = new URL(targetPath, window.location.origin);
      const currentUrl = new URL(window.location.href);
      const normalizedTarget =
        resolvedUrl.pathname + resolvedUrl.search + resolvedUrl.hash;

      if (
        resolvedUrl.pathname === currentUrl.pathname &&
        resolvedUrl.search === currentUrl.search
      ) {
        return;
      }

      clearTimers();

      const reduced = prefersReducedMotion();
      reducedMotionRef.current = reduced;
      targetPathRef.current = normalizedTarget;
      originPathnameRef.current = pathname;
      minHoldElapsedRef.current = false;
      routeChangedRef.current = resolvedUrl.pathname === pathname;
      revealingStartedRef.current = false;

      const fadeOutMs = reduced ? REDUCED_FADE_OUT_MS : FADE_OUT_MS;
      const whiteHoldMs = reduced ? REDUCED_WHITE_HOLD_MS : WHITE_HOLD_MS;

      // Iniciar la navegación de inmediato en paralelo con el fade-out (0ms de espera muerta)
      phaseRef.current = 'fading-out';
      setPhase('fading-out');
      router.push(normalizedTarget);

      fadeTimerRef.current = window.setTimeout(() => {
        phaseRef.current = 'holding-white';
        setPhase('holding-white');

        if (whiteHoldMs <= 0) {
          minHoldElapsedRef.current = true;
          maybeReveal();
        } else {
          holdTimerRef.current = window.setTimeout(() => {
            minHoldElapsedRef.current = true;
            maybeReveal();
          }, whiteHoldMs);
        }

        safetyTimerRef.current = window.setTimeout(() => {
          if (targetPathRef.current) {
            window.location.assign(targetPathRef.current);
          } else {
            phaseRef.current = 'idle';
            setPhase('idle');
          }
        }, SAFETY_TIMEOUT_MS);
      }, fadeOutMs);
    },
    [clearTimers, maybeReveal, pathname, router]
  );

  const registerLoading = useCallback(() => {
    activeLoadingCountRef.current += 1;
    return () => {
      activeLoadingCountRef.current = Math.max(
        0,
        activeLoadingCountRef.current - 1
      );
      if (activeLoadingCountRef.current === 0) {
        maybeReveal();
      }
    };
  }, [maybeReveal]);

  const notifyDestinationReady = useCallback(
    (routePath: string) => {
      if (phaseRef.current !== 'holding-white') return;
      if (!targetPathRef.current || pathname === routePath) {
        routeChangedRef.current = true;
        maybeReveal();
      }
    },
    [maybeReveal, pathname]
  );

  // Detectar cuando Next.js completa el cambio de ruta (incluso durante fading-out)
  useEffect(() => {
    if (
      (phase === 'fading-out' || phase === 'holding-white') &&
      targetPathRef.current &&
      pathname !== originPathnameRef.current
    ) {
      routeChangedRef.current = true;
      if (phase === 'holding-white') {
        maybeReveal();
      }
    }
  }, [pathname, phase, maybeReveal]);

  // Interceptar globalmente todos los clics en enlaces internos (<Link> / <a>)
  useEffect(() => {
    function handleDocumentClick(e: MouseEvent) {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (!target) return;

      const anchor = target.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;

      // No interceptar si el clic ocurrió en un control interactivo dentro del enlace
      const innerInteractive = target.closest(
        'button, input, select, textarea'
      );
      if (innerInteractive && anchor.contains(innerInteractive)) {
        return;
      }

      if (
        (anchor.target && anchor.target !== '_self') ||
        anchor.hasAttribute('download') ||
        anchor.dataset.noTransition === 'true'
      ) {
        return;
      }

      const rawHref = anchor.getAttribute('href');
      if (
        !rawHref ||
        rawHref.startsWith('#') ||
        rawHref.startsWith('mailto:') ||
        rawHref.startsWith('tel:') ||
        rawHref.startsWith('javascript:')
      ) {
        return;
      }

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }

      if (url.origin !== window.location.origin) return;
      if (url.pathname.startsWith('/api/')) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      startAuthTransition(url.pathname + url.search + url.hash);
    }

    document.addEventListener('click', handleDocumentClick, true);
    return () => {
      document.removeEventListener('click', handleDocumentClick, true);
    };
  }, [startAuthTransition]);

  return (
    <AuthTransitionContext.Provider
      value={{
        phase,
        startAuthTransition,
        navigateWithTransition: startAuthTransition,
        notifyDestinationReady,
        registerLoading,
      }}
    >
      {children}

      {phase !== 'idle' && (
        <div
          aria-hidden="true"
          className={`fixed inset-0 z-[100] bg-white ${
            phase === 'fading-out'
              ? 'pointer-events-auto opacity-100 transition-opacity duration-[140ms] ease-out'
              : phase === 'holding-white'
                ? 'pointer-events-auto opacity-100 transition-none'
                : 'pointer-events-none opacity-0 transition-opacity duration-[220ms] ease-out'
          }`}
        />
      )}
    </AuthTransitionContext.Provider>
  );
}
