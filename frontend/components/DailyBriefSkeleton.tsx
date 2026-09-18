export function DailyBriefSkeleton() {
  return (
    <div
      className="mb-8 motion-safe:animate-pulse"
      aria-label="Loading daily brief"
      role="status"
    >
      <div className="mb-6 h-9 w-3/4 rounded bg-[var(--cb-skeleton)]" />
      <div className="grid gap-8 border-y border-[var(--cb-border)] py-6 md:grid-cols-2">
        <div>
          <div className="aspect-[1.9] rounded bg-[var(--cb-skeleton-muted)]" />
          <div className="mt-5 h-7 w-full rounded bg-[var(--cb-skeleton)]" />
          <div className="mt-3 h-5 w-3/4 rounded bg-[var(--cb-skeleton)]" />
        </div>
        <div className="space-y-7">
          {[0, 1, 2, 3].map((i) => (
            <div key={i}>
              <div className="h-3 w-20 rounded bg-[var(--cb-skeleton)]" />
              <div className="mt-3 h-5 w-full rounded bg-[var(--cb-skeleton-muted)]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
