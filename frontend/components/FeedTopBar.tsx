"use client";
import type { RefObject } from "react";
import { IconSearch } from "./icons";
import { ThemeToggle } from "./ThemeToggle";
type FeedTopBarProps = {
  search: string;
  onSearchChange: (q: string) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  personalized?: boolean;
};
export function FeedTopBar({
  search,
  onSearchChange,
  searchInputRef,
  personalized = false,
}: FeedTopBarProps) {
  return (
    <header className="cb-masthead">
      <a className="cb-skip" href="#main-content">
        Skip to stories
      </a>
      <div className="cb-masthead-inner">
        <div className="cb-brand">
          <span className="cb-brand-mark" aria-hidden>
            cb.
          </span>
          <div>
            <h1 className="font-display">
              Canada Brief<span className="cb-brand-period">.</span>
            </h1>
            <p>
              {personalized
                ? "Your perspective. Your daily brief."
                : "A little context. A clearer Canada."}
            </p>
          </div>
        </div>
        <div className="cb-header-tools">
          <ThemeToggle />
        </div>
        <div className="cb-search-wrap">
          <label htmlFor="feed-search" className="sr-only">
            Search stories
          </label>
          <IconSearch className="h-[18px] w-[18px]" />
          <input
            ref={searchInputRef}
            id="feed-search"
            type="search"
            autoComplete="off"
            placeholder="Search stories, places, topics…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="news-search-input"
          />
        </div>
      </div>
    </header>
  );
}
