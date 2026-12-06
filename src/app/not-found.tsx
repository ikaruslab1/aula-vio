import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#090A0F] px-6 text-center text-white">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/12 bg-[#131722] text-blue-400">
        <Compass className="h-7 w-7" />
      </div>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">
        Recurso no encontrado
      </h1>
      <p className="mt-2 max-w-md text-sm text-zinc-400">
        La materia o sesión que intentas abrir no existe o fue retirada por el profesor.
      </p>
      <Link
        href="/materias"
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
      >
        <ArrowLeft className="h-4 w-4" />
        Ir al panel de materias
      </Link>
    </main>
  );
}
