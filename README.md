# Canada Brief

**Canada Brief** is a fast, calm news reader for **Canadian headlines**. A short daily brief sits on top of a ranked feed, coverage of the same story from several outlets is grouped into one card, and Local mode shows news for your city. A FastAPI backend ingests and ranks RSS feeds; a Next.js app presents them.

## Live demo

**[canada-brief.vercel.app](https://canada-brief.vercel.app/)**

## Features

- **Daily brief** — the top five stories of the day, with summaries and an estimated read time
- **Ranked feed** — national and regional stories, grouped across outlets ("3 sources") and filterable by topic and source
- **Story view** — headline, summary, publisher photo and a link to the full article
- **Local mode** — news for 118 Canadian cities from their own CBC, Global News and (where available) CityNews feeds, with national news after
- **Search, saved stories and followed topics** — saved stories and preferences stay in the browser (no account)
- **Light and dark themes**, a mobile layout with bottom navigation

## Tech stack

| Layer      | Technology                                                   |
| ---------- | ------------------------------------------------------------ |
| Frontend   | **Next.js 15**, **React 19**, **TypeScript**, **Tailwind CSS** |
| Backend    | **FastAPI** (Python), **Uvicorn**, **SQLAlchemy**, **feedparser** |
| Database   | **PostgreSQL** (production); SQLite locally                  |
| Clustering | Lexical title matching; optional **OpenAI** embeddings for borderline pairs |
| Summaries  | From the RSS description; optional **OpenAI** rewrite        |
| Tests      | **pytest**, **Vitest**, **Playwright**; GitHub Actions CI    |
| Deployment | **Vercel** (frontend), **Render** (backend)                  |

## How it works

1. **Fetch** — National mode reads national and major regional feeds (`source_registry.py`) plus Google News searches into `news`. Local mode reads the city's own feeds, then its province, then national feeds (`local_source_config.py`) into `news_local`, so other cities' stories are never mixed in. Ingest runs in the background: every `INGEST_INTERVAL_SEC`, and when a request finds the data stale.
2. **Select** — Non-Canadian stories are dropped. Local mode takes the city's own stories first, and Google News items (headline only, no photo) fill at most 35% of each batch.
3. **Photos** — Each story's photo comes from its feed or the article page's `og:image`. Stories without a real photo show as text-only cards; stock images and Google logos are never used.
4. **Cluster** — The same story from different outlets is grouped by headline similarity, with optional OpenAI embeddings for close calls.
5. **Classify and rank** — Each story gets one topic (Politics, Business, Crime, …) and a score that favours fresh, widely covered stories.
6. **Summarize** — A summary is taken from the RSS description at ingest and trimmed to whole sentences. With `OPENAI_API_KEY` set, summaries on the requested page are rewritten in the background.
7. **Serve** — The API returns paginated JSON. The home page is rendered on the server with the first page and the daily brief already in it.

## Repository layout

```
canada-brief/
├── backend/           # FastAPI app
│   ├── main.py        # API routes and background ingest
│   ├── database.py    # SQLAlchemy models, queries, locks, retention
│   ├── services/      # feeds, ingest, clustering, ranking, topics, summaries
│   ├── tests/         # pytest
│   └── requirements.txt
├── frontend/          # Next.js app
│   ├── app/           # page (server-rendered first page + brief)
│   ├── components/    # feed, brief, story view, Local, profile
│   ├── lib/           # API client, preferences, saved stories
│   └── tests/         # Vitest and Playwright
├── data/              # canadian_cities.json (Local mode allowlist)
├── .github/workflows/ # CI
└── README.md
```

## Prerequisites

- **Python 3.10+** (CI uses 3.12)
- **Node.js 18.18+** (CI uses 22)

## Backend (local)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # optional: DATABASE_URL, OPENAI_API_KEY
uvicorn main:app --reload --port 8000
```

- API: <http://localhost:8000> — interactive docs at <http://localhost:8000/docs>
- `GET /news` — paginated feed (`page`, `page_size`, `mode=general|local`, `city`, `province`, `q`); total count in `X-Total-Count`, `X-Refresh-Pending: true` while a first ingest is running
- `GET /daily-brief` — the day's top five stories
- `GET /health` — health check
- `POST /ingest/run` — on-demand national ingest (see Operations)

Without `DATABASE_URL` the backend uses a local SQLite file (`backend/news.db`). The first request on an empty database starts an ingest; stories appear within a few seconds.

## Frontend (local)

From the **repository root**:

```bash
npm install --prefix frontend
npm run dev
```

Open <http://localhost:3000>. Point `NEXT_PUBLIC_API_URL` at your API if it is not `http://localhost:8000`. It is read at build time, so rebuild after changing it.

## Tests

```bash
pip install -r backend/requirements-dev.txt
python -m pytest backend/tests -q        # backend
npm test --prefix frontend               # frontend unit tests (Vitest)
npm run lint --prefix frontend
npm run test:e2e --prefix frontend       # Playwright; run `npm run build --prefix frontend` first
```

CI (`.github/workflows/test.yml`) runs the backend tests and the frontend tests and build on every push and pull request.

## OpenAI (optional)

1. Copy `backend/.env.example` → `backend/.env`  
2. Set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`)  
3. Restart the backend  

If the key is missing or the API errors, summaries come from the RSS description. With a key, OpenAI embeddings also help group borderline stories (`OPENAI_EMBEDDING_MODEL`, default `text-embedding-3-small`).

## Configuration

Backend settings, all optional (see `backend/.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | SQLite file | PostgreSQL connection string |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | unset | OpenAI summaries and embeddings |
| `INGEST_TOKEN` | unset | Enables `POST /ingest/run` |
| `RETENTION_DAYS` | `7` | Days of national stories kept |
| `INGEST_INTERVAL_SEC` | `150` | Background national ingest interval |
| `GENERAL_INGEST_MAX_AGE_SEC`, `LOCAL_INGEST_MAX_AGE_SEC` | `60` | Age after which a request triggers a background refresh |
| `GOOGLE_NEWS_MAX_SHARE` | `0.35` | Max share of an ingest batch from Google News |
| `IMAGE_FETCH_WORKERS` | `8` | Parallel article-page fetches for photos |
| `DAILY_BRIEF_CACHE_TTL_SEC` | `120` | Server cache for the daily brief |

Frontend: `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`).

## Future improvements

- Accounts to sync saved stories and preferences across devices
- Summaries for Google News items, which arrive as headlines only
- Docker Compose for one-command local runs

## Feed freshness

The server render reuses the last good first page and daily brief for up to 30 seconds (refreshed in the background), so the page appears immediately even when the API is slow or cold; the API itself is never CDN-cached. Server-rendered stories remain visible while the client checks for updates. The client checks again every 60 seconds while visible, and when returning to the tab (focus events within five seconds are coalesced). Pending ingestion is polled every four seconds for up to one minute; failures keep previously loaded stories and show a retry message. The daily brief reloads after the feed check finishes.

National feed requests trigger a background source check when the last successful check is older than `GENERAL_INGEST_MAX_AGE_SEC` (default 60 seconds). Local scopes use `LOCAL_INGEST_MAX_AGE_SEC` (default 60 seconds). Concurrent national requests share an in-process job, with a 30-second retry cooldown. The existing periodic ingestion loop remains a fallback. Failed national source checks do not count as fresh, and empty local fetches cannot erase existing news.

Freshness depends on publisher RSS availability and fetch duration; this is not an instantaneous breaking-news guarantee. On PostgreSQL, ingests take an advisory lock, so multiple workers or instances never ingest the same feed at once (they may still schedule redundant checks). Deploy both frontend and backend to enable this behavior.

## Operations

- **Retention:** after each national ingest, `news` rows older than `RETENTION_DAYS` (default 7) are deleted.
- **Local mode** only accepts city/province pairs listed in `data/canadian_cities.json`; anything else is served the national feed.
- **`POST /ingest/run`** runs a national ingest on demand. It requires an `X-Ingest-Token` header matching `INGEST_TOKEN` and returns 404 when `INGEST_TOKEN` is unset.
- **Schema:** startup adds missing columns but never drops tables; if the schema still doesn't match, the backend refuses to start so it can be fixed by hand.

## License

Use freely for learning and portfolio demos; respect the terms of the underlying news sources and OpenAI.
