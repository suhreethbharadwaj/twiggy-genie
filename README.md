# Twiggy Genie

An AI-powered food ordering platform built for **India AI Open Round 2 (AI Engineer Build)**. Twiggy Genie combines **Google Gemini** (`gemini-3.5-flash-lite`, configurable via `GEMINI_MODEL`), the **Model Context Protocol (MCP)** over Streamable HTTP, a **Next.js App Router** web interface, an **Express Commerce API** with a live backend **order-status simulator**, deterministic **backend guardrails**, and **Neon PostgreSQL (Prisma ORM)**.

> **Release Status:** **Complete — Core M2 Commerce API, all 8 MCP tools, Genie Chat, UI overhaul, and all 4 bonus features are implemented and verified (`8/8` test files, `45/45` tests passing).**

---

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture, Genie-Chat-Only security invariant, ER diagram, prompt-injection defense, and bonus architecture.
- [dataset/README.md](./dataset/README.md) — Official competition dataset specification (strictly read-only).

---

## Key Capabilities (Implemented)

- **Exclusive Genie-Chat-Only Ordering (Backend-Enforced):** Orders can **only** be previewed with a server-signed `x-genie-chat-proof` bound to `{ userId, conversationId }`, and placed after explicit user confirmation (`chatConfirmedAt`) inside the active Genie Chat conversation. Direct REST calls, standalone checkout buttons, spoofed flags (`isGenieChat=true`), and unconfirmed MCP calls are rejected server-side (`403`).
- **Two-Step High-Value Approval (> ₹2,000) & Soft Budget Override:** Orders exceeding `₹2,000` require a separate explicit second approval (`approve-high-value`) inside Genie Chat. User budget limits show a clear amber warning with explicit override (*"Yes, Place Order Anyway"*) instead of blocking orders permanently.
- **Exact M2 Commerce API & Lifecycle:**
  - Composed restaurant search filters (`city`, `cuisine`, `diet`/`vegType`, `maxPrice`, `maxPriceBand`, `minRating`, `maxEtaMinutes` with `deliveryLat`/`deliveryLng`).
  - Honest distance-based ETA (`prepMinutes + Haversine road travel` at configurable `AVERAGE_DELIVERY_SPEED_KMH`, default `22 km/h`; returns `null` when coordinates are missing or invalid).
  - Exact order lifecycle: **`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`** (plus `CANCELLED` only from `PLACED`/`ACCEPTED`/`PREPARING`).
  - **Concurrency-safe backend Order-Status Simulator:** Singleton interval worker advancing persisted orders in PostgreSQL with atomic compare-and-swap guards; skips `CANCELLED`/`DELIVERED`; reflected live in `/orders`.
- **8 Live MCP Tools (`POST /mcp`):** `search_restaurants`, `get_menu`, `search_dishes`, `get_user_profile`, `manage_cart`, `preview_order`, `place_order`, and `track_order` using `@modelcontextprotocol/sdk` Streamable HTTP with Bearer JWT auth, Zod schemas, MCP spec annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`), and zero AI-supplied `user_id` inputs.
- **Deterministic Guardrails & Prompt-Injection Defense:** `veg`, `egg`, `nonveg`, and `jain` dietary checks, case-insensitive allergen exclusions, closed-restaurant blocking, IST overnight opening hours (`10:00-23:00` and `18:00-02:00`), and `<untrusted_data>` isolation for restaurant descriptions.
- **Multi-Address Profiles & Top-Left Address Picker:** Swiggy/Zomato-style saved addresses (`Home`, `Work`, `Friends`, `Other`) with recipient names, phone, mandatory city & address on `/profile`, and a top-left header address switcher driving Home discovery & city locking inside Genie Chat.
- **Bonus 1 — Voice Ordering:** Browser Web Speech API (`en-IN`) mic input + `Voice On/Off` auto-speak + per-message `Listen` replay inside `/chat` and group chat. *(Works best in Google Chrome or Edge.)*
- **Bonus 2 — Hinglish Support:** Natural English & Hinglish chat understanding, starter prompts, and responses.
- **Bonus 3 — Group Orders (`/group` & `/group/[code]`):** Shared invite links (`TWG-XXXXXX`), auto-join, member breakdown showing who added what & individual subtotals, per-member diet/allergen guardrails, **host Lock / Unlock controls** (host keeps edit access while locked; friends are blocked server-side), **embedded Genie Chat inside group orders**, and host finalization straight into Genie Chat checkout.
- **Bonus 4 — Time-of-Day & Live Weather Suggestions:** Live IST meal slots (*Breakfast*, *Lunch*, *Evening Cravings*, *Dinner*, *Late-Night*) + free Open-Meteo weather picks right on `/` (zero API keys, graceful fallback).

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Language | TypeScript (`5.9.3`) |
| Monorepo | npm workspaces (`apps/*`, `services/*`, `packages/*`) |
| Frontend | Next.js (`15.5.31`), React (`19`), Tailwind CSS (`4`), App Router |
| Commerce API | Node.js, Express (`5`), Helmet, CORS, Zod, JWT, `bcryptjs` |
| Database | Neon Serverless PostgreSQL, Prisma ORM (`6.19.3`, 13 models + `PhoneOtp`, 4 migrations) |
| MCP Server | Official `@modelcontextprotocol/sdk` (`1.32.3`), Streamable HTTP at `/mcp` |
| AI Agent | Vercel AI SDK v7 (`ai`), `@ai-sdk/google` (`GEMINI_MODEL`, default `gemini-3.5-flash-lite`) |
| Testing | Vitest (`3`) — 8 suites, 45 passing tests |

---

## Repository Structure

```text
twiggy-genie/
├── apps/web/               # Next.js App Router (/, /login, /register, /profile, /chat, /group, /group/[code], /orders)
├── services/
│   ├── api/                # Express Commerce API + Group Orders + Order Simulator + SSE agent endpoint
│   ├── mcp/                # MCP server (Streamable HTTP @ /mcp, 8 annotated live tools)
│   └── agent/              # Vercel AI SDK + Gemini + MCP client runner
├── packages/
│   ├── shared/             # Shared domain types, constants, and 8 MCP tool contracts
│   ├── database/           # Prisma schema, migrations, bulk seed & DB verifier
│   └── guardrails/         # Deterministic dietary, allergen, budget, confirmation & injection rules
├── scripts/
│   ├── verify-dataset.mjs  # Read-only competition dataset verifier
│   └── eval-intents.mjs    # Live end-to-end evaluation harness over dataset/intents.json
├── tests/                  # 8 Vitest suites (45 tests: unit, M2, live Neon API, live MCP client)
├── dataset/                # ORIGINAL competition dataset (STRICTLY READ-ONLY)
├── render.yaml             # Render Blueprint for deploying @twiggy/mcp and @twiggy/api
├── ARCHITECTURE.md         # System design, security flows, ER diagram & trade-offs
├── package.json            # Root npm workspace manifest
└── .env.example            # Environment variable template (no secrets)
```

---

## Prerequisites & Setup

- **Node.js** `>= 20.0.0` (verified on `v24.24.0`)
- **npm** `>= 10.0.0` (verified on `11.21.3`)
- Neon PostgreSQL project (pooled `DATABASE_URL` + direct `DATABASE_URL_UNPOOLED`)
- Google Gemini API key (`GEMINI_API_KEY`)

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (never commit .env)
cp .env.example .env
# Set DATABASE_URL, DATABASE_URL_UNPOOLED, JWT_SECRET, GEMINI_API_KEY, and optional GEMINI_MODEL

# 3. Generate Prisma client, apply migrations, seed dataset, and verify
npm run prisma:generate
npm run db:migrate
npm run db:seed
npm run db:verify
```

*(PowerShell: use `Copy-Item .env.example .env` instead of `cp`.)*

---

## Running Locally (3 Services)

```bash
npm run dev:api   # Express Commerce API + Order Simulator on http://localhost:4000
npm run dev:mcp   # MCP Server on http://localhost:4001/mcp
npm run dev:web   # Next.js Web App on http://localhost:3000
```

---

## Verification Commands

```bash
npm run build:packages   # Build @twiggy/shared, @twiggy/guardrails, @twiggy/database
npm run build:services   # Build @twiggy/mcp, @twiggy/agent, @twiggy/api
npm run build:web        # Build Next.js production bundle (10 routes)
npm run typecheck        # Type-check all 7 workspaces
npm test                 # Run all 8 Vitest suites (45/45 passing)
npm run db:verify        # Verify Neon DB matches dataset (120 restaurants, 3,000 dishes)
npm run dataset:verify   # Verify original dataset counts (read-only)

# Live Gemini intent evaluation (rate-limit safe for Free Tier 15 RPM)
EVAL_LIMIT=40 EVAL_DELAY_MS=5000 npm run eval:intents
```

---

## Implementation Status

| Component | Status | Notes |
| --- | --- | --- |
| Monorepo & shared TypeScript configs | **Implemented** | 7 workspaces |
| `@twiggy/database` (Prisma + Neon) | **Implemented** | Migrated schema (incl. M2 `OrderStatus`), 120 restaurants & 3,000 dishes seeded |
| `@twiggy/guardrails` | **Implemented** | Diet, allergens, soft budget override, `> ₹2,000` gate, injection detection |
| `@twiggy/api` Express Commerce API | **Implemented** | Auth (email/phone + remember me), profile, addresses, M2 restaurant search & ETA, menu, cart, orders lifecycle, **order simulator**, group orders, agent SSE |
| Genie-Chat-Only Ordering Security | **Implemented** | Server-signed `x-genie-chat-proof`, explicit in-chat confirm + high-value gate, invalidation |
| `@twiggy/mcp` Server (`/mcp`) | **Implemented** | 8 live annotated tools over Streamable HTTP with Bearer JWT auth |
| `@twiggy/agent` Gemini + MCP Client | **Implemented** | Streaming Vercel AI SDK v7 (`gemini-3.5-flash-lite`), `toolContextSummary`, empty-reply fallback, city lock, English + Hinglish |
| `@twiggy/web` Next.js App | **Implemented** | `/`, `/login`, `/register`, `/profile`, `/chat`, `/group`, `/group/[code]`, `/orders` (5-step live tracking) |
| **Bonus:** Browser Voice Ordering | **Implemented** | `en-IN` Web Speech API mic input + `Voice On/Off` & `Listen` TTS replay |
| **Bonus:** Hinglish Support | **Implemented** | Natural English & Hinglish chat understanding and replies |
| **Bonus:** Group Orders | **Implemented** | Shared invite links, auto-join, member breakdown, host Lock/Unlock, embedded Genie Chat |
| **Bonus:** Weather / Time Contextual Recs | **Implemented** | Live IST meal slots + free Open-Meteo weather picks on `/` |
| Live SSE Order Push (`/api/v1/events`) | **Planned (501)** | `/orders` auto-polls every 6s to show live simulator updates |
| Server-Side DB Conversation History | **Planned** | Active & archived chat history is persisted per user in browser `localStorage`; backend uses `InMemoryConversationStore` |

---

## Deployment

- **Backend & MCP (`@twiggy/api`, `@twiggy/mcp`):** Deploy on [Render](https://render.com) using the included [render.yaml](./render.yaml) Blueprint.
- **Frontend (`@twiggy/web`):** Deploy on [Vercel](https://vercel.com) with **Root Directory** set to `apps/web` and `NEXT_PUBLIC_API_URL` pointing to your deployed API service.

---

## Known Notes

- **Gemini Model:** Google's API returned HTTP `404` for `gemini-2.5-flash` on new keys; the app uses `GEMINI_MODEL` from `.env` (default `gemini-3.5-flash-lite`).
- **Original Dataset Rules:** `dataset/` files (`restaurants.json`/`.csv`, `dishes.json`/`.csv`, `intents.json`, `README.md`) are **never modified, normalized, or regenerated**. All unusual values (`spice_level: 0`, 9 closed restaurants, overnight hours `18:00-02:00`, duplicate dish names, and 8 prompt-injection descriptions) are preserved intact and handled safely in application code.
- **Security Audit Note:** `npm audit --omit=dev` flags transitive advisories in `prisma@6`, `next@15`, and `zod@3` whose automated fixes require breaking major upgrades (`prisma@8`, `next@16`, `zod@4`). Mitigations include strict Zod collection/string caps, `1mb` JSON request body limit, Helmet headers, explicit CORS allowlist, and pinned compatible SDK versions.

---

## AI Tools Usage Disclosure

Parts of Twiggy Genie (monorepo scaffolding, Prisma schema, service/UI implementation drafts, tests, and documentation) were created with AI coding tool assistance under developer direction. All code, database state, security invariants, dataset hashes, automated tests (`45/45`), and live Gemini evaluations (`38/40`, `0` model failures) were executed and verified locally.
