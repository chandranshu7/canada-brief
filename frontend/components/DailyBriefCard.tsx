"use client";

import { useCallback, useEffect, useState } from "react";
import type { Article } from "@/lib/types";
import { fetchDailyBrief, type DailyBriefStory } from "@/lib/api";
import { formatPublishedDisplay } from "@/lib/formatPublished";
import { getHeroImageDisplay, getVideoThumbnailUrl } from "@/lib/heroImage";
import { DailyBriefSkeleton } from "./DailyBriefSkeleton";

function BriefStoryImage({
  imageUrl,
  videoUrl,
}: {
  imageUrl?: string;
  videoUrl?: string;
}) {
  const [broken, setBroken] = useState(false);
  const src =
    getHeroImageDisplay(imageUrl ?? "").src ||
    getVideoThumbnailUrl(videoUrl ?? "");
  if (!src || broken)
    return (
      <div className="cb-lead-art" aria-hidden>
        <span className="font-display">
          The big
          <br />
          picture.
        </span>
        <span className="cb-art-caption">CANADA / IN FOCUS</span>
      </div>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="cb-lead-image"
      src={src}
      alt=""
      width={900}
      height={560}
      loading="eager"
      fetchPriority="high"
      decoding="async"
      onError={() => setBroken(true)}
    />
  );
}

type DailyBriefCardProps = {
  apiBaseUrl: string;
  reloadNonce: number;
  onArticleOpen: (article: Article) => void;
};

function storyToArticle(s: DailyBriefStory): Article {
  const cat = (s.category ?? "").trim();
  return {
    id: s.id,
    title: s.title,
    summary: s.summary,
    source: s.source,
    link: s.link,
    published: s.published,
    category: cat || undefined,
    topic_category: cat || undefined,
    region: s.region,
    image_url: s.image_url,
    video_url: s.video_url,
  };
}

function formatBriefTitleLine(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00.000Z`);
  const formatted = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(d);
  return `The Brief — ${formatted}`;
}

export function DailyBriefCard({
  apiBaseUrl,
  reloadNonce,
  onArticleOpen,
}: DailyBriefCardProps) {
  const [stories, setStories] = useState<DailyBriefStory[]>([]);
  const [headerLine, setHeaderLine] = useState<string | null>(null);
  const [readLabel, setReadLabel] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDailyBrief(apiBaseUrl);
      setStories(data.stories ?? []);
      setHeaderLine(formatBriefTitleLine(data.brief_date));
      setReadLabel(data.estimated_read_time_label || "");
    } catch {
      setStories([]);
      setHeaderLine(null);
      setReadLabel("");
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    void load();
  }, [load, reloadNonce]);

  if (loading) return <DailyBriefSkeleton />;
  if (!headerLine || stories.length === 0) return null;

  return (
    <section className="cb-brief" aria-labelledby="brief-title">
      <div className="cb-brief-heading">
        <div>
          <p className="cb-eyebrow">YOUR DAILY PERSPECTIVE</p>
          <h2 id="brief-title" className="font-display">
            The world moves fast.
            <br className="sm:hidden" /> Get the brief.
          </h2>
        </div>
        <div className="cb-edition">
          <p>{headerLine.replace("The Brief — ", "")}</p>
          <span>{readLabel || "Your daily digest"}</span>
        </div>
      </div>
      <ol className="cb-brief-grid">
        {stories.map((s, i) => (
          <li
            key={s.id ?? `${s.link}-${i}`}
            className={i === 0 ? "cb-lead" : "cb-digest-item"}
          >
            <button
              type="button"
              onClick={() => onArticleOpen(storyToArticle(s))}
              className="cb-brief-link group"
            >
              {i === 0 && (
                <BriefStoryImage
                  imageUrl={s.image_url}
                  videoUrl={s.video_url}
                />
              )}
              <div className="cb-brief-copy">
                <p className="cb-eyebrow">
                  {i === 0
                    ? "IN THE SPOTLIGHT"
                    : String(i + 1).padStart(2, "0")}
                  <span>{s.category || "Canada"}</span>
                </p>
                <h3 className="font-display">{s.title}</h3>
                {i === 0 && (
                  <p className="cb-lead-summary">
                    {s.summary || "Open the story for more context."}
                  </p>
                )}
                <p className="cb-story-meta">
                  {s.source}
                  {s.published && (
                    <>
                      {" "}
                      · <time>{formatPublishedDisplay(s.published)}</time>
                    </>
                  )}
                </p>
              </div>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
