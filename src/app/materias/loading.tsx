import { RouteLoadingSentinel } from '@/components/transitions/AuthTransitionProvider';

export default function MateriasLoading() {
  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white text-black lg:h-screen lg:grid-cols-5 lg:overflow-hidden">
      <RouteLoadingSentinel />
      <aside className="flex flex-col justify-between border-b border-neutral-200 bg-white px-6 py-7 sm:px-10 lg:col-span-2 lg:h-full lg:border-b-0 lg:border-r lg:border-neutral-200 lg:px-10 lg:py-9 xl:px-12 xl:py-10">
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 animate-pulse rounded-xl bg-neutral-100" />
            <div className="space-y-1.5">
              <div className="h-3.5 w-20 animate-pulse rounded bg-neutral-200" />
              <div className="h-2.5 w-36 animate-pulse rounded bg-neutral-100" />
            </div>
          </div>
          <div className="space-y-2.5 pl-3.5">
            <div className="h-3 w-24 animate-pulse rounded bg-neutral-200" />
            <div className="h-2.5 w-40 animate-pulse rounded bg-neutral-100" />
            <div className="h-2.5 w-32 animate-pulse rounded bg-neutral-100" />
          </div>
        </div>

        <div className="my-8 space-y-4 lg:my-auto">
          <div className="h-3 w-44 animate-pulse rounded bg-neutral-100" />
          <div className="h-9 w-64 animate-pulse rounded bg-neutral-200" />
          <div className="h-4 w-72 animate-pulse rounded bg-neutral-100" />
        </div>

        <div className="border-t border-neutral-100 pt-5">
          <div className="h-3 w-28 animate-pulse rounded bg-neutral-100" />
        </div>
      </aside>

      {[0, 1, 2].map((col) => (
        <div
          key={col}
          className={`flex min-h-[300px] flex-col justify-between border-b border-neutral-200 bg-white px-7 py-8 lg:col-span-1 lg:h-full lg:min-h-0 lg:border-b-0 lg:border-l lg:border-neutral-200/80 ${
            col === 0 ? 'lg:border-l-0' : ''
          }`}
        >
          <div className="h-5 w-20 animate-pulse rounded-full bg-neutral-100" />
          <div className="my-auto space-y-4">
            <div className="h-14 w-28 animate-pulse rounded bg-neutral-200" />
            <div className="space-y-1.5">
              <div className="h-3 w-24 animate-pulse rounded bg-neutral-100" />
              <div className="h-3 w-36 animate-pulse rounded bg-neutral-100" />
            </div>
            <div className="h-6 w-44 animate-pulse rounded bg-neutral-200" />
          </div>
          <div className="flex items-center justify-between">
            <div className="h-3 w-28 animate-pulse rounded bg-neutral-100" />
            <div className="h-7 w-7 animate-pulse rounded-full bg-neutral-100" />
          </div>
        </div>
      ))}
    </div>
  );
}
