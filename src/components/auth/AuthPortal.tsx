'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { formatFullName } from '@/types/database';
import { ShiroLogo } from '@/components/brand/ShiroLogo';
import { useAuthTransition } from '@/components/transitions/AuthTransitionProvider';

const AeroShards = dynamic(() => import('./AeroShards'), {
  ssr: false,
  loading: () => (
    <div
      aria-hidden="true"
      className="h-full w-full bg-[radial-gradient(ellipse_at_28%_30%,rgba(121,121,121,0.18),transparent_60%),linear-gradient(180deg,#050505_0%,#000000_100%)]"
    />
  ),
});

interface LookupStudentPreview {
  id: string;
  account_number: string;
  first_name: string;
  paternal_surname: string;
  maternal_surname: string;
  group_code: string;
}

const HERO_CAROUSEL_ITEMS = [
  'Seguimiento de clases en tiempo real con presentaciones sincronizadas.',
  'Quizzes interactivos y evaluación universitaria en una sola plataforma.',
  'Estadísticas en tiempo real de resultados de evaluación.',
] as const;

const WELCOME_WORDS = ['Bienvenido', 'Bienvenida', 'Bienvenide'] as const;

const SHIRO_STUDY_QUOTES = [
  '¿5 segundos viéndome brincar? ¡A estudiar!',
  'Brinco bonito, pero no paso exámenes por ti.',
  'Tu promedio llora mientras me haces hover.',
  'Oye… ¿y si mejor entras a tu clase?',
  'Si estudiar diera XP, ya serías nivel 100. ¡Dale!',
  'Me halagas, pero esos apuntes no se leen solos.',
  '¡Ey! Suelta el mouse y abre tu sesión.',
  'Spoiler: verme saltar no viene en el examen.',
  '¿Procrastinando con un gato cúbico? Clásico.',
  '¡Ándale! Inicia sesión antes de que pase lista.',
] as const;

export function AuthPortal() {
  const { phase, startAuthTransition } = useAuthTransition();
  const isExiting = phase === 'fading-out' || phase === 'holding-white';

  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [tabDirection, setTabDirection] = useState<'left' | 'right' | null>(
    null
  );
  const [isDesktop, setIsDesktop] = useState(false);
  const [mountAeroShards, setMountAeroShards] = useState(false);
  const [webGpuFailed, setWebGpuFailed] = useState(false);

  // Estado: Carrusel de género para "Bienvenido/a/e de vuelta" (cada 5s)
  const [welcomeIndex, setWelcomeIndex] = useState(0);
  const [prevWelcomeIndex, setPrevWelcomeIndex] = useState<number | null>(null);

  // Estado: Carrusel vertical de texto (sección izquierda)
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [prevCarouselIndex, setPrevCarouselIndex] = useState<number | null>(
    null
  );

  // Estado: Caja de diálogo de Shiro-03 al mantener hover > 5s
  const [shiroQuote, setShiroQuote] = useState<string | null>(null);
  const [showShiroBubble, setShowShiroBubble] = useState(false);
  const hoverDelayRef = useRef<number | null>(null);
  const repeatIntervalRef = useRef<number | null>(null);
  const hideBubbleRef = useRef<number | null>(null);
  const lastQuoteIndexRef = useRef<number>(-1);

  // Estado: Iniciar sesión
  const [loginAccount, setLoginAccount] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [notFoundAccount, setNotFoundAccount] = useState<string | null>(null);

  // Estado: Paso PIN Docente (cuenta 922609)
  const [showProfessorPin, setShowProfessorPin] = useState(false);
  const [professorPin, setProfessorPin] = useState('');
  const [pinLoading, setPinLoading] = useState(false);

  // Estado: Modal de confirmación de estudiante
  const [pendingStudent, setPendingStudent] =
    useState<LookupStudentPreview | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Estado: Registrarse
  const [firstName, setFirstName] = useState('');
  const [paternalSurname, setPaternalSurname] = useState('');
  const [maternalSurname, setMaternalSurname] = useState('');
  const [registerAccount, setRegisterAccount] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => setIsDesktop(mediaQuery.matches);
    handleChange();
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  // Diferir la inicialización pesada de WebGPU/vgpu hasta después del primer pintado del formulario
  useEffect(() => {
    if (!isDesktop) {
      setMountAeroShards(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setMountAeroShards(true);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isDesktop]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setWelcomeIndex((current) => {
        setPrevWelcomeIndex(current);
        return (current + 1) % WELCOME_WORDS.length;
      });
    }, 5000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    const interval = window.setInterval(() => {
      setCarouselIndex((current) => {
        setPrevCarouselIndex(current);
        return (current + 1) % HERO_CAROUSEL_ITEMS.length;
      });
    }, 4500);
    return () => window.clearInterval(interval);
  }, [isDesktop]);

  const clearShiroTimers = useCallback(() => {
    if (hoverDelayRef.current !== null) {
      window.clearTimeout(hoverDelayRef.current);
      hoverDelayRef.current = null;
    }
    if (repeatIntervalRef.current !== null) {
      window.clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
    if (hideBubbleRef.current !== null) {
      window.clearTimeout(hideBubbleRef.current);
      hideBubbleRef.current = null;
    }
  }, []);

  const showRandomShiroQuote = useCallback(() => {
    let nextIndex = Math.floor(Math.random() * SHIRO_STUDY_QUOTES.length);
    if (nextIndex === lastQuoteIndexRef.current) {
      nextIndex = (nextIndex + 1) % SHIRO_STUDY_QUOTES.length;
    }
    lastQuoteIndexRef.current = nextIndex;
    setShiroQuote(SHIRO_STUDY_QUOTES[nextIndex]);
    setShowShiroBubble(true);

    if (hideBubbleRef.current !== null) {
      window.clearTimeout(hideBubbleRef.current);
    }
    hideBubbleRef.current = window.setTimeout(() => {
      setShowShiroBubble(false);
    }, 6000);
  }, []);

  const handleShiroMouseEnter = useCallback(() => {
    clearShiroTimers();
    hoverDelayRef.current = window.setTimeout(() => {
      showRandomShiroQuote();
      repeatIntervalRef.current = window.setInterval(() => {
        showRandomShiroQuote();
      }, 15000);
    }, 5000);
  }, [clearShiroTimers, showRandomShiroQuote]);

  const handleShiroMouseLeave = useCallback(() => {
    clearShiroTimers();
    setShowShiroBubble(false);
  }, [clearShiroTimers]);

  useEffect(() => {
    return () => clearShiroTimers();
  }, [clearShiroTimers]);

  async function handleLookupSubmit(e: FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setNotFoundAccount(null);
    setLoginLoading(true);

    try {
      const res = await fetch('/api/auth/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountNumber: loginAccount }),
      });

      const data = await res.json();

      if (!res.ok) {
        setLoginError(data.error || 'Número de cuenta inválido.');
        return;
      }

      if (data.status === 'professor_pin_required') {
        setShowProfessorPin(true);
        setProfessorPin('');
        return;
      }

      if (data.status === 'found_student' && data.student) {
        setPendingStudent(data.student as LookupStudentPreview);
        return;
      }

      if (data.status === 'not_found') {
        setNotFoundAccount(data.accountNumber || loginAccount);
      }
    } catch {
      setLoginError('Error de red al verificar la cuenta. Intenta nuevamente.');
    } finally {
      setLoginLoading(false);
    }
  }

  function navigateAfterAuth(redirectTo: unknown) {
    const target =
      typeof redirectTo === 'string' &&
      redirectTo.startsWith('/') &&
      !redirectTo.startsWith('//')
        ? redirectTo
        : '/materias';
    startAuthTransition(target);
  }

  async function handleProfessorPinSubmit(e: FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setPinLoading(true);
    let navigating = false;

    try {
      const res = await fetch('/api/auth/login-professor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountNumber: loginAccount,
          pin: professorPin,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'PIN incorrecto.');
        return;
      }

      navigating = true;
      navigateAfterAuth(data.redirectTo);
    } catch {
      setLoginError('Error de red al validar el PIN docente.');
    } finally {
      if (!navigating) {
        setPinLoading(false);
      }
    }
  }

  async function handleConfirmStudentIdentity() {
    if (!pendingStudent) return;
    setConfirmLoading(true);
    setLoginError(null);
    let navigating = false;

    try {
      const res = await fetch('/api/auth/confirm-student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountNumber: pendingStudent.account_number }),
      });

      const data = await res.json();
      if (!res.ok) {
        setPendingStudent(null);
        setLoginError(data.error || 'No se pudo iniciar sesión.');
        return;
      }

      navigating = true;
      navigateAfterAuth(data.redirectTo);
    } catch {
      setPendingStudent(null);
      setLoginError('Error de conexión al confirmar tu identidad.');
    } finally {
      if (!navigating) {
        setConfirmLoading(false);
      }
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setRegisterError(null);
    setRegisterLoading(true);
    let navigating = false;

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName,
          paternalSurname,
          maternalSurname,
          accountNumber: registerAccount,
          groupCode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setRegisterError(data.error || 'No se pudo completar el registro.');
        return;
      }

      navigating = true;
      navigateAfterAuth(data.redirectTo);
    } catch {
      setRegisterError('Error de red al registrar la cuenta.');
    } finally {
      if (!navigating) {
        setRegisterLoading(false);
      }
    }
  }

  function switchTab(nextTab: 'login' | 'register') {
    if (nextTab === activeTab) return;
    setTabDirection(nextTab === 'register' ? 'left' : 'right');
    setActiveTab(nextTab);
    if (nextTab === 'register') {
      setShowProfessorPin(false);
    }
    setLoginError(null);
    setRegisterError(null);
  }

  function switchToRegisterWithAccount(prefillAccount: string) {
    setRegisterAccount(prefillAccount);
    setNotFoundAccount(null);
    setLoginError(null);
    setTabDirection('left');
    setActiveTab('register');
  }

  return (
    <div
      className={`relative min-h-screen w-full bg-white lg:h-screen lg:overflow-hidden ${
        isExiting ? 'pointer-events-none select-none' : ''
      }`}
    >
      {/* Animación WebGPU en todo el fondo (solo en escritorio; carga diferida tras el primer pintado) */}
      {isDesktop && (
        <div
          className={`fixed inset-0 z-0 bg-black transition-opacity duration-[600ms] ease-out ${
            isExiting ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {mountAeroShards && !webGpuFailed ? (
            <AeroShards
              shardColor="#797979"
              accentColor="#000000"
              placement="left"
              material="glass"
              markers="plus"
              count={450}
              depthOfField={1}
              vignette={0.29}
              mouseInteraction
              pulseOnClick
              holdToGather
              shardSize={0.67}
              spread={1.2}
              billow={1.92}
              speed={0.34}
              scale={0.98}
              glow={1.5}
              grain={0.05}
              mouseStrength={1}
              parallax={1}
              onError={() => setWebGpuFailed(true)}
            />
          ) : (
            <div
              aria-hidden="true"
              className="h-full w-full bg-[radial-gradient(ellipse_at_28%_30%,rgba(121,121,121,0.22),transparent_60%),linear-gradient(180deg,#050505_0%,#000000_100%)]"
            />
          )}
        </div>
      )}

      {/* Contenido en dos secciones sobre el fondo animado */}
      <div className="relative z-10 flex min-h-screen w-full lg:h-screen">
        {/* Sección izquierda (6/10) transparente para lucir la animación en fondo negro */}
        <section
          aria-label="Presentación de Shiro-03"
          className="pointer-events-none hidden lg:flex lg:w-[60%] lg:flex-col lg:items-center lg:justify-end lg:px-12 lg:pb-16"
        >
          <div
            className={`flex w-full max-w-md flex-col items-center text-center transition-all duration-500 ease-out ${
              isExiting
                ? 'translate-y-2 scale-[0.98] opacity-0'
                : 'translate-y-0 scale-100 opacity-100'
            }`}
          >
            <div className="relative mb-6">
              {/* Caja de diálogo de Shiro-03 tras >10s de hover */}
              <div
                role="status"
                aria-live="polite"
                className={`pointer-events-none absolute bottom-full left-1/2 z-20 mb-3.5 w-64 -translate-x-1/2 rounded-2xl border border-zinc-200/80 bg-white px-4 py-2.5 text-center text-xs font-medium leading-snug text-zinc-900 shadow-2xl transition-all duration-500 ease-out ${
                  showShiroBubble && shiroQuote
                    ? 'translate-y-0 scale-100 opacity-100'
                    : 'translate-y-2 scale-95 opacity-0'
                }`}
              >
                <span>{shiroQuote ?? ''}</span>
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-zinc-200/80 bg-white"
                />
              </div>

              <div
                onMouseEnter={handleShiroMouseEnter}
                onMouseLeave={handleShiroMouseLeave}
                className="index-zoom-in group pointer-events-auto flex h-16 w-16 cursor-pointer items-center justify-center rounded-2xl border border-white/15 bg-zinc-900/75 text-white shadow-2xl backdrop-blur-md"
              >
                <ShiroLogo className="h-11 w-11" aria-hidden="true" />
              </div>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-white xl:text-4xl">
              <span
                className="index-fade-up block"
                style={{ animationDelay: '120ms' }}
              >
                Shiro-03
              </span>
              <span
                className="index-fade-up mt-1.5 block text-lg font-medium text-zinc-400 xl:text-xl"
                style={{ animationDelay: '240ms' }}
              >
                Aula interactiva en tiempo real
              </span>
            </h1>

            {/* Carrusel vertical de textos con fade out */}
            <div
              className="index-fade-up relative mt-3.5 h-12 w-full overflow-hidden"
              style={{ animationDelay: '360ms' }}
            >
              {HERO_CAROUSEL_ITEMS.map((item, index) => {
                const isActive = index === carouselIndex;
                const isLeaving = index === prevCarouselIndex && !isActive;

                return (
                  <p
                    key={item}
                    aria-hidden={!isActive}
                    className={`absolute inset-0 flex items-center justify-center px-2 text-sm leading-relaxed text-zinc-400 ${
                      isActive
                        ? 'translate-y-0 opacity-100 transition-all duration-500 ease-out'
                        : isLeaving
                          ? '-translate-y-4 opacity-0 transition-all duration-500 ease-out'
                          : 'translate-y-4 opacity-0'
                    }`}
                  >
                    {item}
                  </p>
                );
              })}
            </div>

            <div
              className="index-fade-up pointer-events-auto mt-6 flex items-center gap-2"
              style={{ animationDelay: '460ms' }}
            >
              {HERO_CAROUSEL_ITEMS.map((item, index) => (
                <button
                  key={item}
                  type="button"
                  aria-label={`Mostrar mensaje ${index + 1}`}
                  onClick={() => {
                    if (index === carouselIndex) return;
                    setPrevCarouselIndex(carouselIndex);
                    setCarouselIndex(index);
                  }}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    index === carouselIndex
                      ? 'w-5 bg-white'
                      : 'w-1.5 bg-white/25 hover:bg-white/50'
                  }`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Sección derecha (4/10) con margen para dejar ver el borde negro + animación */}
        <section
          aria-label="Formularios de acceso"
          className="flex min-h-screen w-full lg:h-screen lg:min-h-0 lg:w-[40%] lg:min-w-[420px] lg:p-3.5 xl:p-4"
        >
          <div
            className={`flex w-full flex-col justify-between bg-white px-6 py-6 text-zinc-900 [color-scheme:light] transition-shadow duration-500 ease-out sm:px-10 sm:py-8 lg:overflow-y-auto lg:rounded-[22px] lg:px-8 lg:py-7 xl:px-10 ${
              isExiting ? 'lg:shadow-none' : 'lg:shadow-2xl'
            }`}
          >
            {/* Barra superior del bloque blanco */}
            <header
              className={`flex items-center justify-between gap-4 transition-all duration-500 ease-out ${
                isExiting
                  ? '-translate-y-1 opacity-0'
                  : 'translate-y-0 opacity-100'
              }`}
            >
              <div className="flex flex-col lg:hidden">
                <span className="text-sm font-semibold leading-tight tracking-tight text-zinc-900">
                  Shiro-03
                </span>
                <span className="text-[11px] leading-tight text-zinc-500">
                  Aula interactiva en tiempo real
                </span>
              </div>

              <div className="group ml-auto flex cursor-pointer items-center">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-950 text-white shadow-sm">
                  <ShiroLogo className="h-6 w-6" aria-hidden="true" />
                </div>
              </div>
            </header>

            {/* Contenedor central de formularios */}
            <main
              className={`mx-auto my-auto w-full max-w-sm py-8 transition-all duration-500 ease-out ${
                isExiting
                  ? 'translate-y-2 scale-[0.985] opacity-0'
                  : 'translate-y-0 scale-100 opacity-100'
              }`}
            >
              <div className="mb-6 text-center">
                <h2
                  className="index-fade-up text-2xl font-semibold tracking-tight text-zinc-950"
                  style={{ animationDelay: '120ms' }}
                >
                  {activeTab === 'login' ? (
                    showProfessorPin ? (
                      'Acceso Docente'
                    ) : (
                      <span className="inline-flex items-baseline justify-center gap-1.5">
                        <span className="relative inline-grid overflow-hidden align-bottom">
                          {WELCOME_WORDS.map((word, index) => {
                            const isActive = index === welcomeIndex;
                            const isLeaving =
                              index === prevWelcomeIndex && !isActive;

                            return (
                              <span
                                key={word}
                                aria-hidden={!isActive}
                                className={`col-start-1 row-start-1 block ${
                                  isActive
                                    ? 'translate-y-0 opacity-100 transition-all duration-500 ease-out'
                                    : isLeaving
                                      ? '-translate-y-3 opacity-0 transition-all duration-500 ease-out'
                                      : 'translate-y-3 opacity-0'
                                }`}
                              >
                                {word}
                              </span>
                            );
                          })}
                        </span>
                        <span>de vuelta</span>
                      </span>
                    )
                  ) : (
                    'Crea tu cuenta'
                  )}
                </h2>
                <p
                  className="index-fade-up mt-1.5 text-sm text-zinc-500"
                  style={{ animationDelay: '240ms' }}
                >
                  {activeTab === 'login'
                    ? showProfessorPin
                      ? 'Ingresa tu PIN de seguridad para abrir el panel de profesor.'
                      : 'Ingresa tu número de cuenta UNAM para acceder a tus clases.'
                    : 'Completa tus datos académicos para unirte a tus sesiones.'}
                </p>
              </div>

              {/* Selector de pestañas con indicador deslizable */}
              <div
                role="tablist"
                aria-label="Acceso o registro"
                className="relative mb-6 grid grid-cols-2 rounded-xl bg-zinc-100 p-1"
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-white shadow-sm transition-transform duration-300 ease-out ${
                    activeTab === 'register' ? 'translate-x-full' : 'translate-x-0'
                  }`}
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'login'}
                  onClick={() => switchTab('login')}
                  className={`relative z-10 rounded-lg py-2 text-sm font-medium transition-colors duration-200 ${
                    activeTab === 'login'
                      ? 'text-zinc-950'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'register'}
                  onClick={() => switchTab('register')}
                  className={`relative z-10 rounded-lg py-2 text-sm font-medium transition-colors duration-200 ${
                    activeTab === 'register'
                      ? 'text-zinc-950'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  Registrarse
                </button>
              </div>

              <div
                key={activeTab}
                className={
                  tabDirection === 'left'
                    ? 'tab-fade-left'
                    : tabDirection === 'right'
                      ? 'tab-fade-right'
                      : undefined
                }
              >
              {activeTab === 'login' ? (
                !showProfessorPin ? (
                  <form onSubmit={handleLookupSubmit} className="space-y-5">
                    <div>
                      <label
                        htmlFor="login-account"
                        className="mb-1.5 block text-xs font-medium text-zinc-700"
                      >
                        Número de cuenta UNAM
                      </label>
                      <input
                        id="login-account"
                        type="text"
                        inputMode="numeric"
                        autoComplete="username"
                        placeholder="Ej. 319012345"
                        value={loginAccount}
                        onChange={(e) => {
                          setLoginAccount(e.target.value);
                          setLoginError(null);
                          setNotFoundAccount(null);
                        }}
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-base tracking-wider text-zinc-950 placeholder-zinc-400 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                        required
                      />
                      <p className="mt-1.5 text-xs text-zinc-500">
                        Ingresa tus 9 dígitos numéricos sin espacios ni guiones.
                      </p>
                    </div>

                    {loginError && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                        <span>{loginError}</span>
                      </div>
                    )}

                    {notFoundAccount && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                        <p className="font-medium text-amber-900">
                          Cuenta no registrada aún
                        </p>
                        <p className="mt-1 text-xs text-amber-800">
                          El número de cuenta{' '}
                          <span className="font-mono font-semibold">
                            {notFoundAccount}
                          </span>{' '}
                          todavía no está dado de alta en la plataforma.
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            switchToRegisterWithAccount(notFoundAccount)
                          }
                          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-900/10 px-3 py-1.5 text-xs font-semibold text-amber-950 transition hover:bg-amber-900/15"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Completar mi registro ahora
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loginLoading}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50"
                    >
                      {loginLoading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Verificando...
                        </>
                      ) : (
                        <>
                          Siguiente
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  /* Flujo exclusivo de PIN docente para cuenta 922609 */
                  <form
                    onSubmit={handleProfessorPinSubmit}
                    className="space-y-5"
                  >
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                          Acceso Docente Verificado
                        </span>
                        <span className="font-mono text-xs text-amber-700">
                          Cuenta {loginAccount}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-amber-900/80">
                        Ingresa tu PIN numérico de seguridad para abrir el panel
                        de profesor.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="professor-pin"
                        className="mb-1.5 block text-xs font-medium text-zinc-700"
                      >
                        PIN de Profesor (4 dígitos)
                      </label>
                      <div className="relative">
                        <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                        <input
                          id="professor-pin"
                          type="password"
                          inputMode="numeric"
                          maxLength={8}
                          autoFocus
                          placeholder="••••"
                          value={professorPin}
                          onChange={(e) => {
                            setProfessorPin(e.target.value);
                            setLoginError(null);
                          }}
                          className="w-full rounded-xl border border-zinc-200 bg-white py-2.5 pl-10 pr-4 font-mono text-lg tracking-[0.35em] text-zinc-950 placeholder-zinc-400 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                          required
                        />
                      </div>
                    </div>

                    {loginError && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                        <span>{loginError}</span>
                      </div>
                    )}

                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfessorPin(false);
                          setProfessorPin('');
                          setLoginError(null);
                        }}
                        className="w-1/3 rounded-xl border border-zinc-200 bg-white px-3 py-3 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50"
                      >
                        Atrás
                      </button>
                      <button
                        type="submit"
                        disabled={pinLoading}
                        className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                      >
                        {pinLoading ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Validando PIN...
                          </>
                        ) : (
                          'Ingresar como profesor'
                        )}
                      </button>
                    </div>
                  </form>
                )
              ) : (
                /* Pestaña Registrarse */
                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="reg-first-name"
                      className="mb-1.5 block text-xs font-medium text-zinc-700"
                    >
                      Nombre(s) *
                    </label>
                    <input
                      id="reg-first-name"
                      type="text"
                      placeholder="Ej. María Fernanda"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder-zinc-400 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="reg-paternal"
                        className="mb-1.5 block text-xs font-medium text-zinc-700"
                      >
                        Apellido paterno *
                      </label>
                      <input
                        id="reg-paternal"
                        type="text"
                        placeholder="Ej. Hernández"
                        value={paternalSurname}
                        onChange={(e) => setPaternalSurname(e.target.value)}
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder-zinc-400 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                        required
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reg-maternal"
                        className="mb-1.5 block text-xs font-medium text-zinc-700"
                      >
                        Apellido materno *
                      </label>
                      <input
                        id="reg-maternal"
                        type="text"
                        placeholder="Ej. López"
                        value={maternalSurname}
                        onChange={(e) => setMaternalSurname(e.target.value)}
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder-zinc-400 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-5">
                    <div className="sm:col-span-3">
                      <label
                        htmlFor="reg-account"
                        className="mb-1.5 block text-xs font-medium text-zinc-700"
                      >
                        Cuenta UNAM (9 dígitos) *
                      </label>
                      <input
                        id="reg-account"
                        type="text"
                        inputMode="numeric"
                        placeholder="319012345"
                        value={registerAccount}
                        onChange={(e) => setRegisterAccount(e.target.value)}
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-sm tracking-wider text-zinc-950 placeholder-zinc-400 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                        required
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor="reg-group"
                        className="mb-1.5 block text-xs font-medium text-zinc-700"
                      >
                        Grupo *
                      </label>
                      <input
                        id="reg-group"
                        type="text"
                        placeholder="Ej. 1501"
                        value={groupCode}
                        onChange={(e) => setGroupCode(e.target.value)}
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-zinc-950 placeholder-zinc-400 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                        required
                      />
                    </div>
                  </div>

                  <p className="rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 py-2 text-[11px] leading-relaxed text-zinc-500">
                    Verifica cuidadosamente tus datos y grupo antes de
                    continuar. Una vez registrado, solo el profesor podrá
                    modificar tu información.
                  </p>

                  {registerError && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                      <span>{registerError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={registerLoading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {registerLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Creando cuenta...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Registrarme e ingresar
                      </>
                    )}
                  </button>
                </form>
              )}
              </div>
            </main>

            {/* Pie de página del bloque blanco */}
            <footer
              className={`flex flex-col items-center justify-center text-center text-xs leading-relaxed text-zinc-400 transition-all duration-500 ease-out ${
                isExiting
                  ? 'translate-y-1 opacity-0'
                  : 'translate-y-0 opacity-100'
              }`}
            >
              <span>© 2026 Shiro-03</span>
              <span>By ikarusLabs</span>
            </footer>
          </div>
        </section>
      </div>

      {/* Modal de confirmación de identidad para estudiantes registrados */}
      {pendingStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-identity-title"
          className={`fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm transition-opacity duration-500 ease-out ${
            isExiting ? 'pointer-events-none opacity-0' : 'opacity-100'
          }`}
        >
          <div
            className={`w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 shadow-2xl transition-all duration-500 ease-out ${
              isExiting ? 'scale-95 opacity-0' : 'scale-100 opacity-100'
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 text-zinc-900">
                <UserCheck className="h-5 w-5" />
              </div>
              <button
                type="button"
                onClick={() => setPendingStudent(null)}
                disabled={confirmLoading}
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900"
                aria-label="Cerrar modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h2
              id="confirm-identity-title"
              className="mt-4 text-lg font-semibold text-zinc-950"
            >
              Confirma tu identidad
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Verifica que los siguientes datos académicos correspondan a ti
              antes de iniciar sesión:
            </p>

            <div className="mt-5 space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
              <div>
                <span className="block text-[11px] uppercase tracking-wider text-zinc-500">
                  Nombre completo
                </span>
                <span className="mt-0.5 block text-base font-semibold text-zinc-950">
                  {formatFullName(pendingStudent)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 border-t border-zinc-200 pt-3">
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-zinc-500">
                    Número de cuenta
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-medium text-zinc-900">
                    {pendingStudent.account_number}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-zinc-500">
                    Grupo asignado
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-medium text-zinc-900">
                    {pendingStudent.group_code}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => setPendingStudent(null)}
                disabled={confirmLoading}
                className="flex-1 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmStudentIdentity}
                disabled={confirmLoading}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50"
              >
                {confirmLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Ingresando...
                  </>
                ) : (
                  'Sí, soy yo'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
