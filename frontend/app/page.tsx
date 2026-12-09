import { unstable_cache } from "next/cache";
import { NewsFeed } from "@/components/NewsFeed";
import { DEFAULT_PAGE_SIZE, fetchDailyBrief, fetchNewsPage } from "@/lib/api";

export const dynamic = "force-dynamic";

// No HTML is sent until these resolve, and the API can take seconds (cold host, remote
// DB). Serve the last good responses (stale after 30s, refreshed in the background);
// the client re-checks freshness right after mount. Failed fetches are never cached.
const getFirstPage = unstable_cache(
  () =>
    fetchNewsPage({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      mode: "general",
      signal: AbortSignal.timeout(5_000),
    }),
  ["home-first-page-v1"],
  { revalidate: 30 },
);
const getBrief = unstable_cache(() => fetchDailyBrief(undefined, 5_000), ["home-brief-v1"], {
  revalidate: 30,
});

export default async function Home() {
  const [page, brief] = await Promise.allSettled([getFirstPage(), getBrief()]);
  // Keep the page available during API cold starts; the client retries.
  for (const r of [page, brief]) {
    if (r.status === "rejected") console.warn("[Home] prefetch failed", r.reason);
  }
  return (
    <NewsFeed
      initialPage={page.status === "fulfilled" ? page.value : null}
      initialBrief={brief.status === "fulfilled" ? brief.value : null}
    />
  );
}
