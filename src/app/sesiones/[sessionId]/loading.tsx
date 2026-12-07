import { RouteLoadingSentinel } from '@/components/transitions/AuthTransitionProvider';

export default function LiveSessionLoading() {
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#090A0F] text-[#F3F4F8]">
      <RouteLoadingSentinel />
      <header className="flex h-15 shrink-0 items-center justify-between gap-3 border-b border-white/8 bg-[#0E1018] px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 animate-pulse rounded-lg bg-white/10" />
          <div className="space-y-1.5">
            <div className="h-2.5 w-36 animate-pulse rounded bg-white/10" />
            <div className="h-3.5 w-52 animate-pulse rounded bg-white/15" />
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-16 animate-pulse rounded-lg bg-white/10" />
          <div className="h-8 w-24 animate-pulse rounded-xl bg-white/10" />
          <div className="h-8 w-28 animate-pulse rounded-xl bg-white/10" />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col justify-between p-3 sm:p-5">
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-white/6 bg-[#0E111A]/60">
            <div className="flex flex-col items-center gap-3">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white" />
              <span className="text-xs text-zinc-400">
                Conectando con la sesión en vivo...
              </span>
            </div>
          </div>

          <div className="mt-3 flex h-12 items-center justify-between rounded-2xl border border-white/8 bg-[#10131C] px-4">
            <div className="flex gap-2">
              <div className="h-7 w-20 animate-pulse rounded-xl bg-white/10" />
              <div className="h-7 w-20 animate-pulse rounded-xl bg-white/10" />
            </div>
            <div className="h-7 w-32 animate-pulse rounded-xl bg-white/10" />
          </div>
        </div>

        <aside className="hidden w-80 shrink-0 border-l border-white/8 bg-[#0E111A] p-4 lg:flex lg:w-96 lg:flex-col lg:gap-4">
          <div className="h-10 w-full animate-pulse rounded-xl bg-white/10" />
          <div className="h-4 w-36 animate-pulse rounded bg-white/10" />
          <div className="flex-1 space-y-3">
            <div className="h-16 w-full animate-pulse rounded-xl bg-white/6" />
            <div className="h-16 w-5/6 animate-pulse rounded-xl bg-white/6" />
          </div>
        </aside>
      </div>
    </div>
  );
}
