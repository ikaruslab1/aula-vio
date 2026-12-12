import { RouteLoadingSentinel } from '@/components/transitions/AuthTransitionProvider';

export default function ProfessorSessionQuizzesLoading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#090A0F] text-[#F3F4F8]">
      <RouteLoadingSentinel />
      <div className="flex flex-col items-center gap-3">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white" />
        <span className="text-xs font-medium text-zinc-400">
          Cargando editor visual de quizzes...
        </span>
      </div>
    </div>
  );
}
