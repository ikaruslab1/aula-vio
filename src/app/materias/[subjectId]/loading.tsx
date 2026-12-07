import { RouteLoadingSentinel } from '@/components/transitions/AuthTransitionProvider';

export default function SubjectSessionsLoading() {
  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white text-black lg:h-screen lg:grid-cols-6 lg:overflow-hidden">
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
            <div className="h-2.5 w-44 animate-pulse rounded bg-neutral-100" />
            <div className="h-2.5 w-36 animate-pulse rounded bg-neutral-100" />
          </div>
        </div>

        <div className="my-8 space-y-4 lg:my-auto">
          <div className="h-3 w-40 animate-pulse rounded bg-neutral-100" />
          <div className="h-9 w-64 animate-pulse rounded bg-neutral-200" />
          <div className="h-4 w-56 animate-pulse rounded bg-neutral-100" />
        </div>

        <div className="border-t border-neutral-100 pt-5">
          <div className="h-3 w-28 animate-pulse rounded bg-neutral-100" />
        </div>
      </aside>

      <main className="bg-white px-6 py-8 sm:px-8 lg:col-span-4 lg:h-full lg:px-10 lg:py-10 xl:px-12 xl:py-12">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 2xl:grid-cols-3">
          {[0, 1].map((card) => (
            <div
              key={card}
              className="flex h-[360px] flex-col justify-between rounded-[18px] border border-neutral-200/80 bg-neutral-100/80 p-6 animate-pulse"
            >
              <div className="h-6 w-24 rounded-full bg-neutral-200" />
              <div className="space-y-3">
                <div className="h-6 w-4/5 rounded bg-neutral-200" />
                <div className="h-3.5 w-2/3 rounded bg-neutral-200/80" />
                <div className="flex gap-2">
                  <div className="h-5 w-24 rounded bg-neutral-200/80" />
                  <div className="h-5 w-16 rounded bg-neutral-200/80" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
