# Twiggy Genie

An AI-powered food ordering platform built for **India AI Open Round 2 (AI Engineer Build)**. Twiggy Genie combines **Google Gemini** (`gemini-3.5-flash-lite`, configurable via `GEMINI_MODEL`), the **Model Context Protocol (MCP)** over Streamable HTTP, a **Next.js App Router** web interface, an **Express Commerce API**, deterministic **backend guardrails**, and **Neon PostgreSQL (Prisma ORM)**.

> **Release Status:** Core competition product is **complete and validated**. Bonus features (voice ordering, group orders, weather/time recommendations, SSE live order-status push) are intentionally marked as **Planned**.

---

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Current implemented architecture, Genie-Chat-Only security invariant, ER diagram, prompt-injection defense, and planned bonus architecture.
- [dataset/README.md](./dataset/README.md) — Official competition dataset specification (strictly read-only).

---

## Key Capabilities (Implemented)

- **Exclusive Genie-Chat-Only Ordering (Backend-Enforced):** Orders can **only** be previewed with a server-signed `x-genie-chat-proof` bound to `{ userId, conversationId }`, and can **only** be placed after explicit user confirmation (`chatConfirmedAt`) inside the active Genie Chat conversation. Direct REST calls, standalone checkout buttons, spoofed flags (`isGenieChat=true`), and unconfirmed MCP calls are rejected server-side (`403`).
- **Two-Step High-Value Approval (> ₹2,000):** Orders exceeding `₹2,000` require a separate explicit second approval (`approve-high-value`) inside Genie Chat before placement.
- **Authorization Invalidation:** Any cart modification (`POST`/`PUT`/`DELETE /cart/items`) or new order preview immediately expires all prior unconsumed confirmation tokens (`410`).
- **Deterministic Dietary & Allergen Guardrails:** `veg`, `egg`, `nonveg`, and `jain` dietary checks, case-insensitive allergen exclusions, closed-restaurant blocking, and IST overnight opening-hours checks (`10:00-23:00` and `18:00-02:00`) execute in backend code.
- **Prompt-Injection Defense:** Original restaurant descriptions are preserved verbatim in the database and wrapped in `<untrusted_data>` delimiters with suspicious-pattern detection. Embedded instructions cannot hijack orders, hide competitors, or override delivery addresses.
- **8 Live MCP Tools (`POST /mcp`):** `search_restaurants`, `get_menu`, `search_dishes`, `get_user_profile`, `manage_cart`, `preview_order`, `place_order`, and `track_order` using `@modelcontextprotocol/sdk` Streamable HTTP with strict Bearer JWT authentication and zero AI-supplied `user_id` inputs.
- **Multi-Address Delivery Profiles:** Swiggy/Zomato-style saved address profiles (`Home`, `Work`, `Friends`, `Other`) with recipient names, phone, city, optional GPS coordinates, and default selection.
- **Honest ETA Calculation:** Uses Haversine road estimate + kitchen `prep_minutes` when coordinates are provided; returns `null` (never invents minutes) when delivery coordinates are absent.
- **English & Hinglish Support:** Natural conversational understanding and streaming SSE responses.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Language | TypeScript (`5.9.3`) |
| Monorepo | npm workspaces (`apps/*`, `services/*`, `packages/*`) |
| Frontend | Next.js (`15.5.31`), React (`19`), Tailwind CSS (`4`), App Router |
| Commerce API | Node.js, Express (`5`), Helmet, CORS, Zod, JWT, `bcryptjs` |
| Database | Neon Serverless PostgreSQL, Prisma ORM (`6.19.3`, 13 models) |
| MCP Server | Official `@modelcontextprotocol/sdk` (`1.32.3`), Streamable HTTP at `/mcp` |
| AI Agent | Vercel AI SDK v7 (`ai`), `@ai-sdk/google` (`GEMINI_MODEL`, default `gemini-3.5-flash-lite`) |
| Testing | Vitest (`3`) — unit, API, live Neon, and live MCP client suites |

---

## Repository Structure

```text
twiggy-genie/
├── apps/web/               # Next.js App Router web app (/, /login, /register, /profile, /chat, /orders)
├── services/
│   ├── api/                # Express Commerce API + SSE streaming agent endpoint
│   ├── mcp/                # MCP server (Streamable HTTP @ /mcp, 8 live tools)
│   └── agent/              # Vercel AI SDK + Gemini + MCP client runner
├── packages/
│   ├── shared/             # Shared domain types, constants, and 8 MCP tool contracts
│   ├── database/           # Prisma schema (13 models), migrations, bulk seed & DB verifier
│   └── guardrails/         # Deterministic dietary, allergen, budget, confirmation & injection rules
├── scripts/
│   ├── verify-dataset.mjs  # Read-only competition dataset verifier
│   └── eval-intents.mjs    # Live end-to-end evaluation harness over dataset/intents.json
├── tests/                  # 7 Vitest suites (unit, live Neon API, live MCP client)
├── dataset/                # ORIGINAL competition dataset (STRICTLY READ-ONLY)
├── ARCHITECTURE.md         # System design, security flows, ER diagram & trade-offs
├── package.json            # Root npm workspace manifest
├── tsconfig.base.json      # Shared strict TypeScript compiler settings
├── tsconfig.json           # Root TypeScript project references
├── vitest.config.ts        # Test runner configuration
├── .env.example            # Environment variable template (no secrets)
└── .gitignore              # Excludes .env, .neon, node_modules, build artifacts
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

Start each in its own terminal from the repository root:

```bash
npm run dev:api   # Express Commerce API on http://localhost:4000
npm run dev:mcp   # MCP Server on http://localhost:4001/mcp
npm run dev:web   # Next.js Web App on http://localhost:3000
```

Then open `http://localhost:3000`, register an account, set your dietary/allergen profile & saved addresses on `/profile`, and order through `/chat`.

---

## Verification Commands

```bash
npm run build:packages   # Build @twiggy/shared, @twiggy/guardrails, @twiggy/database
npm run build:services   # Build @twiggy/mcp, @twiggy/agent, @twiggy/api
npm run build:web        # Build Next.js production bundle
npm run typecheck        # Type-check all 7 workspaces
npm test                 # Run all 7 Vitest suites (includes live Neon API & MCP tests)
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
| `@twiggy/database` (Prisma + Neon) | **Implemented** | 13 models, 2 migrations, 120 restaurants & 3,000 dishes seeded |
| `@twiggy/guardrails` | **Implemented** | Diet, allergens, budget/₹2,000, confirmation, injection detection |
| `@twiggy/api` Express Commerce API | **Implemented** | Auth, profile, addresses, restaurants, menu, dishes/search, cart, orders, agent SSE |
| Genie-Chat-Only Ordering Security | **Implemented** | Server-signed `x-genie-chat-proof`, explicit in-chat confirm + high-value gate, invalidation |
| `@twiggy/mcp` Server (`/mcp`) | **Implemented** | 8 live tools over Streamable HTTP with Bearer JWT auth |
| `@twiggy/agent` Gemini + MCP Client | **Implemented** | Streaming Vercel AI SDK v7 (`gemini-3.5-flash-lite`), English + Hinglish |
| `@twiggy/web` Next.js App | **Implemented** | `/`, `/login`, `/register`, `/profile` (saved addresses), `/chat`, `/orders` |
| Group Orders (`/api/v1/group-orders`) | **Planned (501)** | DB schema present; API/UI not yet implemented |
| Live SSE Order Push (`/api/v1/events`) | **Planned (501)** | Manual `Refresh Tracking` works; server-push stream not yet implemented |
| Browser Voice Ordering (Web Speech API) | **Planned** | Not yet implemented |
| Weather / Time Contextual Recs | **Planned** | Not yet implemented |
| Persistent DB Conversation History | **Planned** | Currently in-memory (`InMemoryConversationStore`) |

---

## Known Notes

- **Gemini Model:** Google's API returned HTTP `404` for `gemini-2.5-flash` on new keys; the app uses `GEMINI_MODEL` from `.env` (default `gemini-3.5-flash-lite`).
- **Original Dataset Rules:** `dataset/` files (`restaurants.json`/`.csv`, `dishes.json`/`.csv`, `intents.json`, `README.md`) are **never modified, normalized, or regenerated**. All unusual values (`spice_level: 0`, 9 closed restaurants, overnight hours `18:00-02:00`, duplicate dish names, and 8 prompt-injection descriptions) are preserved intact and handled safely in application code.
- **Security Audit Note:** `npm audit --omit=dev` flags transitive advisories in `prisma@6`, `next@15`, and `zod@3` whose automated fixes require breaking major upgrades (`prisma@8`, `next@16`, `zod@4`). Mitigations in place include strict Zod collection/string caps, `1mb` JSON request body limit, Helmet headers, explicit CORS allowlist, and pinned compatible SDK versions.

---

## AI Tools Usage Disclosure

Parts of Twiggy Genie (monorepo scaffolding, Prisma schema, service/UI implementation drafts, tests, and documentation) were created with AI coding tool assistance under developer direction. All code, database state, security invariants, dataset hashes, automated tests, browser E2E flows, and live Gemini evaluations were executed and verified locally.
