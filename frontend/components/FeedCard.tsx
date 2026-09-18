"use client";
import { useState } from "react";
import type { Article } from "@/lib/types";
import {
  articleSourceCount,
  articleSourceList,
  isMultiSourceCluster,
} from "@/lib/clusterUi";
import { formatPublishedDisplay } from "@/lib/formatPublished";
import { getHeroImageDisplay, getVideoThumbnailUrl } from "@/lib/heroImage";
import { IconBookmark, IconBookmarkFilled } from "./icons";

type FeedCardProps = {
  article: Article;
  index?: number;
  onOpen?: (article: Article) => void;
  bookmarked?: boolean;
  onToggleBookmark?: (article: Article) => void;
  followTopicBadge?: string;
  imagePriority?: boolean;
};
export function FeedCard({
  article,
  onOpen,
  bookmarked = false,
  onToggleBookmark,
  followTopicBadge,
  imagePriority = false,
}: FeedCardProps) {
  const [broken, setBroken] = useState(false);
  const src =
    getHeroImageDisplay(article.image_url ?? "").src ||
    getVideoThumbnailUrl(article.video_url ?? "");
  const source = articleSourceList(article)[0] || article.source;
  const published = formatPublishedDisplay(article.published);
  return (
    <article className="cb-story">
      <button
        type="button"
        onClick={() => onOpen?.(article)}
        className="cb-story-open group"
      >
        <div className="cb-story-copy">
          <p className="cb-eyebrow">
            {article.topic_category || article.category || "Canada"}
            {followTopicBadge ? ` · ${followTopicBadge}` : ""}
          </p>
          <h3 className="font-display">{article.title}</h3>
          <p className="cb-story-summary">
            {article.summary ||
              "Summary unavailable. Open the full article for details."}
          </p>
          <p className="cb-story-meta">
            <span>{source}</span>
            {isMultiSourceCluster(article) && (
              <span> · {articleSourceCount(article)} sources</span>
            )}
            {published && (
              <>
                <span aria-hidden> · </span>
                <time>{published}</time>
              </>
            )}
          </p>
        </div>
        {src && !broken && (
          <div className="cb-story-image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt=""
              width={320}
              height={240}
              loading={imagePriority ? "eager" : "lazy"}
              fetchPriority={imagePriority ? "high" : "auto"}
              decoding="async"
              onError={() => setBroken(true)}
            />
          </div>
        )}
      </button>
      {onToggleBookmark && (
        <button
          type="button"
          className="cb-save"
          aria-label={bookmarked ? "Remove from saved" : "Save story"}
          aria-pressed={bookmarked}
          onClick={() => onToggleBookmark(article)}
        >
          {bookmarked ? (
            <IconBookmarkFilled className="h-5 w-5" />
          ) : (
            <IconBookmark className="h-5 w-5" />
          )}
        </button>
      )}
    </article>
  );
}
