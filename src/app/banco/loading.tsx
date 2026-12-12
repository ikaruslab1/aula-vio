export default function StudentBankLoading() {
  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white text-black lg:h-screen lg:grid-cols-5">
      <div className="border-b border-neutral-200 p-10 lg:col-span-2 lg:border-b-0 lg:border-r">
        <div className="h-10 w-40 animate-pulse rounded-xl bg-neutral-100" />
        <div className="mt-16 h-8 w-56 animate-pulse rounded-lg bg-neutral-100" />
        <div className="mt-4 h-4 w-72 animate-pulse rounded bg-neutral-100" />
      </div>
      <div className="p-10 lg:col-span-3">
        <div className="h-16 w-48 animate-pulse rounded-xl bg-neutral-100" />
        <div className="mt-8 grid grid-cols-3 gap-3">
          <div className="h-20 animate-pulse rounded-xl bg-neutral-100" />
          <div className="h-20 animate-pulse rounded-xl bg-neutral-100" />
          <div className="h-20 animate-pulse rounded-xl bg-neutral-100" />
        </div>
      </div>
    </div>
  );
}
