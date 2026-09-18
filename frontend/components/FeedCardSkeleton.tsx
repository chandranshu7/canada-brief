/** Loading state follows the compact editorial story layout. */
export function FeedCardSkeleton({
  index = 0,
}: {
  index?: number;
  withBookmark?: boolean;
}) {
  return (
    <div
      className="border-t border-[var(--cb-border)] py-6 motion-safe:animate-pulse"
      style={{ animationDelay: `${index * 50}ms` }}
      aria-hidden
    >
      <div className="h-2 w-20 rounded bg-[var(--cb-skeleton)]" />
      <div className="mt-4 h-5 w-4/5 rounded bg-[var(--cb-skeleton)]" />
      <div className="mt-2 h-5 w-3/5 rounded bg-[var(--cb-skeleton)]" />
      <div className="mt-4 h-3 w-full rounded bg-[var(--cb-skeleton-muted)]" />
      <div className="mt-2 h-3 w-4/5 rounded bg-[var(--cb-skeleton-muted)]" />
      <div className="mt-5 h-2 w-28 rounded bg-[var(--cb-skeleton)]" />
    </div>
  );
}
