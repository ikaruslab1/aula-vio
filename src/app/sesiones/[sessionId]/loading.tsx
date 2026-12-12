import { RouteLoadingSentinel } from '@/components/transitions/AuthTransitionProvider';

export default function LiveSessionLoading() {
  return (
    <div className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-[#050609] text-[#F3F4F8]">
      <RouteLoadingSentinel />

      {/* Placeholder discreto del icono de menú superior derecho */}
      <div className="fixed right-4 top-4 h-11 w-11 animate-pulse rounded-2xl border border-white/10 bg-white/[0.06] opacity-35" />

      <div className="flex flex-col items-center gap-3">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white" />
        <span className="text-xs text-zinc-400">
          Conectando con la sesión en vivo...
        </span>
      </div>
    </div>
  );
}
