# TripSync


**Your Trips. Your Expenses. Your Memories. All in Sync.**

TripSync is a production-quality, full-stack collaborative travel management platform built with Next.js, TypeScript, Tailwind CSS, Shadcn/UI, Framer Motion, Supabase, Google Maps & Places APIs, and the official YouTube IFrame Player API.

---

## Core Modules

1. **Authentication & User Profiles** — Registration with strong password validation, login, forgot password, email verification, avatar uploads, emergency contacts, and persisted Light/Dark/System themes.
2. **Trip Management & Code Joining** — Create trips with auto-generated unique joining codes (e.g., `TRIP-8X92KL`), preview trips before joining, approve/reject join requests, and manage member roles (`owner`, `admin`, `member`).
3. **Splitwise-Style Expense Tracker** — 5 split modes (`equal`, `selected`, `custom`, `percentage`, `unequal`), minimum-cash-flow settlement optimizer, partial payment recording, Recharts analytics, and CSV/PDF export.
4. **Travel Vault** — Categorized document storage backed by Supabase Storage with signed URL previews, downloads, renaming, and private/shared access control.
5. **Live Location Tracking ("Find My Group") & Google Maps** — Opt-in live location sharing via browser Geolocation + Supabase Realtime, configurable separation alerts, nearest meeting point calculation, SOS alerts, and multi-mode Google Maps directions.
6. **Explore Nearby** — Real-time Google Places discovery (temples, attractions, restaurants, hotels, parks, etc.) with ratings, opening status, favorites, group sharing, and one-click Add to Itinerary.
7. **Collaborative Itinerary** — Day-by-day planner with `@dnd-kit` drag-and-drop reordering, member place suggestion approvals, estimated cost rollups, and daily Google Maps routes.
8. **TripSync Watch Party** — Synchronized music listening rooms powered by the official YouTube IFrame Player API, timestamp-based drift correction, shared queue, and real-time room chat.
9. **Real-Time Notifications** — In-app notification bell and notification center powered by Supabase Realtime.
10. **Syncy AI Travel Companion** — Floating AI travel buddy integrated across authenticated pages with real TripSync context awareness, tool-calling, expense splitting, What-If budget simulator, and confirmation-gated database actions.

---

## Prerequisites

- Node.js 20+ (LTS recommended)
- A [Supabase](https://supabase.com) project
- A [Google Cloud](https://console.cloud.google.com) project with **Maps JavaScript API**, **Places API**, **Directions API**, and **Geocoding API** enabled
- (Optional) A **YouTube Data API v3** key for in-app YouTube search (pasting YouTube URLs works without it)

---

## 1. Environment Setup

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

Required variables:

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service role key (never exposed to browser) |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Maps JavaScript API key |
| `GOOGLE_PLACES_API_KEY` | Server-side Google Places & Geocoding API key |
| `YOUTUBE_API_KEY` | Optional YouTube Data API v3 key |
| `SYNCY_AI_PROVIDER` | AI provider mode (`auto`, `gemini`, `groq`, or `openai`; default `auto` fails over Gemini -> Groq -> grounded fallback) |
| `GEMINI_API_KEY` | Server-only Google Gemini API key (primary free-tier provider for Syncy) |
| `GEMINI_MODEL` | Optional Gemini model override (default `gemini-2.5-flash`) |
| `GEMINI_TIMEOUT_MS` | Optional Gemini request timeout in ms (default `9000`) |
| `GROQ_API_KEY` | Server-only Groq API key (free-tier secondary provider at `https://api.groq.com/openai/v1`) |
| `GROQ_MODEL` | Groq model ID (verified free-tier target: `qwen/qwen3.8-27b`) |
| `GROQ_TIMEOUT_MS` | Optional Groq request timeout in ms (default `10000`) |
| `OPENAI_API_KEY` | Optional OpenAI key (only called if `SYNCY_AI_PROVIDER=openai`) |
| `OPENAI_MODEL` | Optional OpenAI model override (default `gpt-4o-mini`) |
| `SYNCY_HEALTH_TOKEN` | Optional secret header (`x-syncy-health-token`) for internal `GET /api/syncy/health` |
| `NEXT_PUBLIC_APP_URL` | Application URL (e.g., `http://localhost:3000`) |

---

## 2. Database Setup (Supabase)

1. Open your Supabase Dashboard → **SQL Editor**.
2. Run the migration script located at:
   `supabase/migrations/001_initial_schema.sql`
3. This creates all 19 normalized PostgreSQL tables, indexes, Row Level Security (RLS) policies, helper functions, auto-profile signup trigger, Realtime publications, and Storage buckets (`avatars`, `trip-covers`, `receipts`, `travel-vault`).

---

## 3. Running Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 4. Verification & Production Build

```bash
npm run typecheck
npm run lint
npm run build
npm run start
```

---

## 5. Deployment (Vercel)

1. Push this repository to GitHub/GitLab.
2. Import the project in [Vercel](https://vercel.com).
3. Add all environment variables from `.env.example` in Vercel Project Settings.
4. Add your production domain to **Supabase → Authentication → URL Configuration → Redirect URLs** (`https://your-domain.com/auth/callback`).
5. Deploy!

> **Note on Syncy Free-Tier Quotas:** Free-tier limits on Google Gemini and Groq (`qwen/qwen3.8-27b`) are subject to change by the providers. Check your active Google AI Studio and Groq Console account limits periodically. TripSync never enables automatic paid billing or paid model failover in `SYNCY_AI_PROVIDER=auto` mode.
