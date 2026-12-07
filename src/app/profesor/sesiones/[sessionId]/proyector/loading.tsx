import { RouteLoadingSentinel } from '@/components/transitions/AuthTransitionProvider';

export default function ProjectorLoading() {
  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center bg-black text-white">
      <RouteLoadingSentinel />
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
        <span className="text-xs font-medium text-zinc-400">
          Preparando vista de proyector...
        </span>
      </div>
    </div>
  );
}
