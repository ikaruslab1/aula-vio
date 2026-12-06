'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  Loader2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { formatFullName } from '@/types/database';

interface LookupStudentPreview {
  id: string;
  account_number: string;
  first_name: string;
  paternal_surname: string;
  maternal_surname: string;
  group_code: string;
}

export function AuthPortal() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');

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

  async function handleProfessorPinSubmit(e: FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setPinLoading(true);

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

      router.push(data.redirectTo || '/materias');
      router.refresh();
    } catch {
      setLoginError('Error de red al validar el PIN docente.');
    } finally {
      setPinLoading(false);
    }
  }

  async function handleConfirmStudentIdentity() {
    if (!pendingStudent) return;
    setConfirmLoading(true);
    setLoginError(null);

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

      router.push(data.redirectTo || '/materias');
      router.refresh();
    } catch {
      setPendingStudent(null);
      setLoginError('Error de conexión al confirmar tu identidad.');
    } finally {
      setConfirmLoading(false);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setRegisterError(null);
    setRegisterLoading(true);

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

      // Al registrarse inicia sesión automáticamente sin mostrar modal de confirmación
      router.push(data.redirectTo || '/materias');
      router.refresh();
    } catch {
      setRegisterError('Error de red al registrar la cuenta.');
    } finally {
      setRegisterLoading(false);
    }
  }

  function switchToRegisterWithAccount(prefillAccount: string) {
    setRegisterAccount(prefillAccount);
    setNotFoundAccount(null);
    setLoginError(null);
    setActiveTab('register');
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#090A0F] px-4 py-12">
      {/* Iluminación ambiental académica sutil */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[38rem] -translate-x-1/2 rounded-full bg-blue-600/10 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/12 bg-[#131621] text-blue-400 shadow-lg">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Aula Interactiva en Vivo
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Seguimiento de clases, presentaciones sincronizadas y evaluación universitaria
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#11131A]/95 p-6 shadow-2xl backdrop-blur-xl sm:p-7">
          {/* Selector de pestañas */}
          <div
            role="tablist"
            aria-label="Acceso o registro"
            className="mb-6 grid grid-cols-2 rounded-xl border border-white/8 bg-[#0B0D13] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'login'}
              onClick={() => {
                setActiveTab('login');
                setLoginError(null);
                setRegisterError(null);
              }}
              className={`rounded-lg py-2.5 text-sm font-medium transition ${
                activeTab === 'login'
                  ? 'bg-[#1B1F2E] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'register'}
              onClick={() => {
                setActiveTab('register');
                setShowProfessorPin(false);
                setLoginError(null);
                setRegisterError(null);
              }}
              className={`rounded-lg py-2.5 text-sm font-medium transition ${
                activeTab === 'register'
                  ? 'bg-[#1B1F2E] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Registrarse
            </button>
          </div>

          {activeTab === 'login' ? (
            !showProfessorPin ? (
              <form onSubmit={handleLookupSubmit} className="space-y-5">
                <div>
                  <label
                    htmlFor="login-account"
                    className="mb-2 block text-xs font-medium uppercase tracking-wider text-zinc-400"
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
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-4 py-3 font-mono text-base tracking-wider text-white placeholder-zinc-600 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                    required
                  />
                  <p className="mt-2 text-xs text-zinc-500">
                    Ingresa tus 9 dígitos numéricos sin espacios ni guiones.
                  </p>
                </div>

                {loginError && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <span>{loginError}</span>
                  </div>
                )}

                {notFoundAccount && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                    <p className="font-medium text-amber-200">
                      Cuenta no registrada aún
                    </p>
                    <p className="mt-1 text-xs text-amber-200/80">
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
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-400/20 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/30"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Completar mi registro ahora
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loginLoading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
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
              <form onSubmit={handleProfessorPinSubmit} className="space-y-5">
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                      Acceso Docente Verificado
                    </span>
                    <span className="font-mono text-xs text-amber-200/80">
                      Cuenta {loginAccount}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    Ingresa tu PIN numérico de seguridad para abrir el panel de profesor.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="professor-pin"
                    className="mb-2 block text-xs font-medium uppercase tracking-wider text-zinc-400"
                  >
                    PIN de Profesor (4 dígitos)
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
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
                      className="w-full rounded-xl border border-white/12 bg-[#0B0D13] py-3 pl-10 pr-4 font-mono text-lg tracking-[0.35em] text-white placeholder-zinc-600 outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                      required
                    />
                  </div>
                </div>

                {loginError && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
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
                    className="w-1/3 rounded-xl border border-white/10 bg-[#161925] px-3 py-3 text-sm font-medium text-zinc-300 transition hover:bg-white/10"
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
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Nombre(s) *
                </label>
                <input
                  id="reg-first-name"
                  type="text"
                  placeholder="Ej. María Fernanda"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-paternal"
                    className="mb-1.5 block text-xs font-medium text-zinc-300"
                  >
                    Apellido paterno *
                  </label>
                  <input
                    id="reg-paternal"
                    type="text"
                    placeholder="Ej. Hernández"
                    value={paternalSurname}
                    onChange={(e) => setPaternalSurname(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="reg-maternal"
                    className="mb-1.5 block text-xs font-medium text-zinc-300"
                  >
                    Apellido materno *
                  </label>
                  <input
                    id="reg-maternal"
                    type="text"
                    placeholder="Ej. López"
                    value={maternalSurname}
                    onChange={(e) => setMaternalSurname(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-blue-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-5">
                <div className="sm:col-span-3">
                  <label
                    htmlFor="reg-account"
                    className="mb-1.5 block text-xs font-medium text-zinc-300"
                  >
                    Número de cuenta UNAM (9 dígitos) *
                  </label>
                  <input
                    id="reg-account"
                    type="text"
                    inputMode="numeric"
                    placeholder="319012345"
                    value={registerAccount}
                    onChange={(e) => setRegisterAccount(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 font-mono text-sm tracking-wider text-white placeholder-zinc-600 outline-none transition focus:border-blue-500"
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="reg-group"
                    className="mb-1.5 block text-xs font-medium text-zinc-300"
                  >
                    Grupo *
                  </label>
                  <input
                    id="reg-group"
                    type="text"
                    placeholder="Ej. 1501"
                    value={groupCode}
                    onChange={(e) => setGroupCode(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0B0D13] px-3.5 py-2.5 font-mono text-sm uppercase text-white placeholder-zinc-600 outline-none transition focus:border-blue-500"
                    required
                  />
                </div>
              </div>

              <p className="rounded-lg border border-white/6 bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-zinc-400">
                Verifica cuidadosamente tus datos y grupo antes de continuar. Una vez registrado, solo el profesor podrá modificar tu información.
              </p>

              {registerError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{registerError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={registerLoading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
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
      </div>

      {/* Modal de confirmación de identidad para estudiantes registrados */}
      {pendingStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-identity-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#141722] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/15 text-blue-400">
                <UserCheck className="h-5 w-5" />
              </div>
              <button
                type="button"
                onClick={() => setPendingStudent(null)}
                disabled={confirmLoading}
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/8 hover:text-white"
                aria-label="Cerrar modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h2
              id="confirm-identity-title"
              className="mt-4 text-lg font-semibold text-white"
            >
              Confirma tu identidad
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Verifica que los siguientes datos académicos correspondan a ti antes de iniciar sesión:
            </p>

            <div className="mt-5 space-y-3 rounded-xl border border-white/8 bg-[#0C0E15] p-4">
              <div>
                <span className="block text-[11px] uppercase tracking-wider text-zinc-500">
                  Nombre completo
                </span>
                <span className="mt-0.5 block text-base font-semibold text-white">
                  {formatFullName(pendingStudent)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 border-t border-white/6 pt-3">
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-zinc-500">
                    Número de cuenta
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-medium text-blue-300">
                    {pendingStudent.account_number}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-zinc-500">
                    Grupo asignado
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-medium text-zinc-200">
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
                className="flex-1 rounded-xl border border-white/10 bg-[#1A1E2B] px-4 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/10 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmStudentIdentity}
                disabled={confirmLoading}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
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
