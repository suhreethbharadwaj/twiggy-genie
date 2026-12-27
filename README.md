# Twiggy Genie

An AI-powered food ordering platform built for **India AI Open Round 2 (AI Engineer Build)**. Twiggy Genie combines **Google Gemini** (`gemini-3.5-flash-lite`, configurable via `GEMINI_MODEL`), the **Model Context Protocol (MCP)** over Streamable HTTP, a **Next.js App Router** web interface, an **Express Commerce API** with a live backend **order-status simulator**, deterministic **backend guardrails**, and **Neon PostgreSQL (Prisma ORM)**.

> **Release Status:** **Complete — All 7 M2 Commerce API requirements, 8 live MCP tools, Genie Chat, UI overhaul, and all 4 bonus features are implemented, migrated, and verified (`8/8` test files, `45/45` tests passing).**

---

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture, Genie-Chat-Only security invariant, ER diagram, M2 lifecycle & simulator, prompt-injection defense, and bonus features.
- [dataset/README.md](./dataset/README.md) — Official competition dataset specification (strictly read-only).

---

## M2 Commerce API Requirements (All 7 Implemented & Verified)

| # | Requirement | Status | Implementation Summary |
| --- | --- | :---: | --- |
| 1 | **Restaurant search filters** | **Implemented** | `GET /api/v1/restaurants` supports composable `city`, `cuisine`, `search`, `diet` / `vegType`, `maxPrice`, `maxPriceBand`, `minRating`, `openOnly`, and `maxEtaMinutes` (with `deliveryLat` & `deliveryLng`). |
| 2 | **Distance-based delivery ETA** | **Implemented** | `Total ETA = Preparation Time + Distance-Based Travel Time` using Haversine distance × `1.35` urban road factor and configurable `AVERAGE_DELIVERY_SPEED_KMH` (default `22 km/h`). Safely returns `null` for missing or invalid coordinates (`|lat|>90`, `|lng|>180`). |
| 3 | **Complete restaurant menus** | **Implemented** | `GET /api/v1/restaurants/:id/menu` returns every dish with `id`, `name`, `price`, `vegType`, `jainFriendly`, `spiceLevel` (`0–5`), `allergens`, `prepMinutes`, and `rating` — preserving original dataset IDs and values. |
| 4 | **User-isolated cart operations** | **Implemented** | `GET /api/v1/cart`, `POST /api/v1/cart/items`, `PUT /api/v1/cart/items/:id`, and `DELETE /api/v1/cart/items/:id` enforce server-side JWT ownership (`404` on cross-user access), compute live subtotals, and invalidate prior order confirmations on any modification. |
| 5 | **Exact order lifecycle** | **Implemented** | **`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`** (plus `CANCELLED` allowed only from `PLACED`, `ACCEPTED`, or `PREPARING`). `DELIVERED` and `CANCELLED` are terminal. Skips and backward transitions return `409 INVALID_STATUS_TRANSITION`. |
| 6 | **Automatic order-status simulator** | **Implemented** | Singleton backend interval worker in `services/api/src/utils/order-simulator.ts` advances persisted orders in PostgreSQL with atomic compare-and-swap guards (`updateMany` matching `id` + current `status`), preventing duplicate/concurrent advancement. Never advances `CANCELLED` or `DELIVERED` orders; survives restarts safely. |
| 7 | **Closed-restaurant protection** | **Implemented** | Server-side enforcement blocks closed or outside-hours restaurants (`409 RESTAURANT_CLOSED`) across `POST /cart/items`, `PUT /cart/items/:id`, `POST /orders/preview`, `POST /orders/confirm`, and Group Orders — preserving IST overnight opening hours (`18:00-02:00`). |

---

## Key Capabilities & Bonus Features

- **Exclusive Genie-Chat-Only Ordering (Backend-Enforced):** Orders can **only** be previewed with a server-signed `x-genie-chat-proof` bound to `{ userId, conversationId }`, and placed after explicit user confirmation (`chatConfirmedAt`) inside the active Genie Chat conversation. Direct REST calls, standalone checkout buttons, spoofed flags (`isGenieChat=true`), and unconfirmed MCP calls are rejected (`403`).
- **Two-Step High-Value Approval (> ₹2,000) & Soft Budget Override:** Orders exceeding `₹2,000` require a separate explicit second approval (`approve-high-value`) inside Genie Chat. User budget limits trigger a **soft warning** (`budgetExceeded: true`, `budgetLimitInr`, `budgetOverageInr`) with an explicit *"Yes, Place Order Anyway"* confirmation inside the Order Summary card.
- **Deterministic Guardrails & Prompt-Injection Defense:** `veg`, `egg`, `nonveg`, and `jain` dietary checks, case-insensitive allergen exclusions, and `<untrusted_data>` wrapping for restaurant descriptions execute strictly in backend code.
- **8 Live MCP Tools (`POST /mcp`):** `search_restaurants`, `get_menu`, `search_dishes`, `get_user_profile`, `manage_cart`, `preview_order`, `place_order`, and `track_order` using `@modelcontextprotocol/sdk` Streamable HTTP with Bearer JWT auth, Zod schemas, MCP spec annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`), and zero AI-supplied `user_id` inputs.
- **Swiggy/Zomato-Style Top-Left Address Picker:** Saved delivery profiles (`Home`, `Work`, `Friends`, `Other`) with recipient names, phone, mandatory city & address on `/profile`, and global header switcher driving Home discovery and strict city locking inside Genie Chat.
- **Bonus 1 — Voice Ordering:** Browser Web Speech API (`en-IN`) mic input + `Voice On/Off` auto-speak + per-message `Listen` replay on `/chat` and group chat. *(Works best in Google Chrome or Edge.)*
- **Bonus 2 — Hinglish Support:** Natural English & Hinglish chat understanding, starter prompts, and responses.
- **Bonus 3 — Group Orders (`/group` & `/group/[code]`):** Shared invite links (`TWG-XXXXXX`), auto-join, member breakdown showing who added what & individual subtotals, per-member diet/allergen guardrails, **host Lock / Unlock** controls (host retains access while locked; friends are blocked server-side with `409`), **embedded Genie Chat**, and host finalization straight into Genie Chat checkout.
- **Bonus 4 — Time-of-Day & Live Weather Suggestions:** Live IST meal slots (*Breakfast*, *Lunch*, *Evening Cravings*, *Dinner*, *Late-Night*) + free Open-Meteo weather picks right on `/` (zero API keys, graceful fallback).

---

## Commerce API Reference

Base URL (local): `http://localhost:4000` (all protected routes require `Authorization: Bearer <JWT>`).

### Health & Metadata
- `GET /health` → `{ status: "ok", service: "@twiggy/api", uptimeSeconds }`
- `GET /api/v1` → `{ activeModel, implementedModules, plannedModules }`

### Auth & Profile
- `POST /api/v1/auth/register` — `{ name, email, password, phone? }` → `201 { token, user, profile }`
- `POST /api/v1/auth/login` — `{ identifier, password }` (email or phone) or `{ email, password }` → `200 { token, user, profile }`
- `GET /api/v1/auth/me` — returns authenticated user + profile
- `GET /api/v1/profile` · `PUT /api/v1/profile` — `diet`, `allergens`, `defaultCity`, `defaultAddress`, `budgetPerOrderInr`, `preferredLanguage`
- `GET /api/v1/addresses` · `POST /api/v1/addresses` · `PUT /api/v1/addresses/:id` · `POST /api/v1/addresses/:id/default` · `DELETE /api/v1/addresses/:id`

### Restaurant Search, Menus & Dishes
- **`GET /api/v1/restaurants`** — Composable query parameters:
  - `city`, `cuisine`, `search`
  - `diet` (`veg` | `egg` | `nonveg` | `jain`) · `vegType` (`veg` | `egg` | `nonveg`)
  - `maxPrice` (INR boundary `<=` matching dishes) · `maxPriceBand` (`1..4`)
  - `minRating` (`0..5`) · `openOnly` (`true` | `false`, default `true`)
  - `deliveryLat`, `deliveryLng` (both required together) · `maxEtaMinutes` (requires coordinates)
  - `limit` (`1..120`), `offset`

  Example request:
  ```bash
  curl "http://localhost:4000/api/v1/restaurants?city=Bengaluru&cuisine=South+Indian&vegType=veg&maxPrice=300&minRating=4&deliveryLat=12.9716&deliveryLng=77.5946&maxEtaMinutes=40"
  ```

  Example response (abbreviated):
  ```json
  {
    "data": {
      "restaurants": [
        {
          "id": "R001",
          "name": "Chaat Hub 1",
          "city": "Bengaluru",
          "cuisine": "South Indian",
          "rating": 4.4,
          "priceBand": 2,
          "openHours": "10:00-23:00",
          "isOrderable": true,
          "estimatedEtaMinutes": 29,
          "eta": {
            "estimatedEtaMinutes": 29,
            "prepMinutes": 19,
            "travelMinutes": 10,
            "distanceKm": 3.4,
            "averageSpeedKmh": 22,
            "etaSource": "calculated_from_coordinates"
          }
        }
      ],
      "total": 1,
      "openOnly": true
    }
  }
  ```

- **`GET /api/v1/restaurants/:id`** — single restaurant details + `<untrusted_data>` wrapper
- **`GET /api/v1/restaurants/:id/menu`** — filters: `diet`, `vegType`, `jainFriendly`, `excludeAllergens`, `minPrice`, `maxPrice`, `minSpiceLevel`, `maxSpiceLevel`, `search`
  ```json
  {
    "id": "D0001",
    "restaurantId": "R001",
    "name": "Mysore Masala Dosa",
    "vegType": "veg",
    "jainFriendly": false,
    "spiceLevel": 2,
    "allergens": ["dairy"],
    "price": 180,
    "prepMinutes": 15,
    "rating": 4.5
  }
  ```
- **`GET /api/v1/dishes/search`** — cross-restaurant search; enforces authenticated user's strictest diet, allergen exclusions, and `defaultCity` fallback when `city` is omitted.

### Cart & Orders
- **`GET /api/v1/cart`** · **`POST /api/v1/cart/items`** (`{ dishId, quantity, notes?, replaceCart? }`) · **`PUT /api/v1/cart/items/:id`** (`{ quantity, notes? }`) · **`DELETE /api/v1/cart/items/:id`**
- **`POST /api/v1/orders/preview`** *(requires `x-genie-chat-proof`)* — returns itemized summary, `subtotalInr`, `deliveryFeeInr` (free ≥ ₹500, else ₹40), `taxInr` (5% GST), `totalInr`, `eta`, `confirmationToken`, `requiresExtraApproval`, `budgetExceeded`, `budgetLimitInr`, `budgetOverageInr`, and `warnings`.
- **`POST /api/v1/agent/conversations/:id/confirm-preview`** — explicit user confirmation inside Genie Chat (`{ confirmationToken }`).
- **`POST /api/v1/agent/conversations/:id/approve-high-value`** — explicit second approval for orders `> ₹2,000`.
- **`POST /api/v1/orders/confirm`** — `{ confirmationToken, conversationId?, confirmHighValue? }` → creates order with status **`PLACED`**.
- **`GET /api/v1/orders`** · **`GET /api/v1/orders/:id`** · **`GET /api/v1/orders/:id/track`**
- **`POST /api/v1/orders/:id/status`** — `{ status }` (enforces strict forward-only M2 lifecycle; invalid skip/backward returns `409 INVALID_STATUS_TRANSITION`).
- **`POST /api/v1/orders/:id/cancel`** — `{ reason? }` (allowed from `PLACED`, `ACCEPTED`, `PREPARING`).

### Group Orders
- `GET /api/v1/group-orders` · `POST /api/v1/group-orders` (`{ restaurantId }`)
- `GET /api/v1/group-orders/:code` · `POST /api/v1/group-orders/:code/join`
- `POST /api/v1/group-orders/:code/items` · `DELETE /api/v1/group-orders/:code/items/:itemId`
- `POST /api/v1/group-orders/:code/lock` · `POST /api/v1/group-orders/:code/unlock` (host-only)
- `POST /api/v1/group-orders/:code/import-to-chat` (host imports shared cart & finalizes into Genie Chat)

### Genie AI Chat (SSE)
- `POST /api/v1/agent/chat` — `{ message, conversationId?, selectedCity? }` → streams `conversation`, `tool-call`, `tool-result`, `text-delta`, `error`, and `done` events.

---

## Delivery ETA Calculation

Implemented in [services/api/src/utils/eta.ts](./services/api/src/utils/eta.ts):

1. Validate both restaurant and delivery coordinates (`-90 ≤ lat ≤ 90`, `-180 ≤ lng ≤ 180`). If missing or invalid, return `estimatedEtaMinutes: null` (`etaSource: "missing_coordinates"`).
2. Compute great-circle Haversine distance (`straightLineKm`).
3. Apply urban road factor: `roadDistanceKm = straightLineKm × 1.35`.
4. Compute travel time at configurable average speed (`AVERAGE_DELIVERY_SPEED_KMH`, default `22 km/h`):
   `travelMinutes = max(8, ceil((roadDistanceKm / averageSpeedKmh) × 60))`
5. Combine with kitchen prep time:
   `Total ETA = prepMinutes + travelMinutes`

---

## Automatic Order-Status Simulator

Implemented in [services/api/src/utils/order-simulator.ts](./services/api/src/utils/order-simulator.ts) and started automatically with `@twiggy/api`:

- Progresses active orders through **`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`**.
- **Configurable environment variables:**
  - `ORDER_SIMULATOR_ENABLED` (default `true`; set `false` / `0` / `off` to disable)
  - `ORDER_SIMULATOR_INTERVAL_MS` (default `30000` — checks every **30 seconds**)
  - `ORDER_SIMULATOR_STEP_MS` (default `25000` — minimum time an order stays in a status before advancing)
- **Safety guarantees:**
  - Never advances `CANCELLED` or `DELIVERED` orders.
  - Uses atomic compare-and-swap (`updateMany` matching both `id` and expected `status`) so concurrent workers cannot double-advance the same order.
  - Single-flight `tickInFlight` guard prevents overlapping ticks; singleton timer prevents duplicate intervals.
  - Reads active orders directly from PostgreSQL on every tick, so server restarts resume seamlessly.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Language | TypeScript (`5.9.3`) |
| Monorepo | npm workspaces (`apps/*`, `services/*`, `packages/*`) |
| Frontend | Next.js (`15.5.31`), React (`19`), Tailwind CSS (`4`), App Router |
| Commerce API | Node.js, Express (`5`), Helmet, CORS, Zod, JWT, `bcryptjs` |
| Database | Neon Serverless PostgreSQL, Prisma ORM (`6.19.3`, 4 migrations) |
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

## Prerequisites, Environment & Setup

- **Node.js** `>= 20.0.0` (verified on `v24.24.0`)
- **npm** `>= 10.0.0` (verified on `11.21.3`)
- Neon PostgreSQL project (`DATABASE_URL` pooled + `DATABASE_URL_UNPOOLED` direct)
- Google Gemini API key (`GEMINI_API_KEY`)

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (never commit .env)
cp .env.example .env    # PowerShell: Copy-Item .env.example .env

# Required in .env:
#   DATABASE_URL=
#   DATABASE_URL_UNPOOLED=
#   JWT_SECRET=
#   GEMINI_API_KEY=
# Optional:
#   GEMINI_MODEL=gemini-3.5-flash-lite
#   PORT=4000
#   MCP_PORT=4001
#   MCP_URL=http://localhost:4001/mcp
#   API_BASE_URL=http://localhost:4000
#   FRONTEND_URL=http://localhost:3000
#   NEXT_PUBLIC_API_URL=http://localhost:4000
#   AVERAGE_DELIVERY_SPEED_KMH=22
#   ORDER_SIMULATOR_ENABLED=true
#   ORDER_SIMULATOR_INTERVAL_MS=30000
#   ORDER_SIMULATOR_STEP_MS=25000

# 3. Generate Prisma client, apply migrations, seed dataset, and verify
npm run prisma:generate
npm run db:migrate
npm run db:seed
npm run db:verify
```

### Running Locally (3 Services)

```bash
npm run dev:api   # Express Commerce API + Order Simulator on http://localhost:4000
npm run dev:mcp   # MCP Server on http://localhost:4001/mcp
npm run dev:web   # Next.js Web App on http://localhost:3000
```

---

## Automated Tests & Verification Results

```bash
npm run build:packages   # PASS (@twiggy/shared, @twiggy/guardrails, @twiggy/database)
npm run build:services   # PASS (@twiggy/mcp, @twiggy/agent, @twiggy/api)
npm run build:web        # PASS (Next.js 15.5.31, 10 routes)
npm run typecheck        # PASS (7/7 workspaces, 0 errors)
npm test                 # PASS (8/8 test files, 45/45 tests in 38.24s)
npm run db:verify        # PASS (120 restaurants, 3,000 dishes, 0 mismatches/duplicates)
npm run dataset:verify   # PASS (6/6 original dataset files unchanged)
```

| Test Suite | Passed | Coverage |
| --- | :---: | --- |
| `tests/workspace-contracts.test.ts` | `3/3` | Shared contracts & system prompt invariants |
| `tests/database-seed.test.ts` | `3/3` | Dataset parity & bulk seed idempotency |
| `tests/guardrails.test.ts` | `7/7` | Diet, allergens, budget/₹2,000, prompt injection |
| `tests/api-health.test.ts` | `4/4` | Health, `/api/v1` modules (incl. `group-orders`), auth `401`, `404` |
| `tests/agent-stream.test.ts` | `3/3` | SSE event formatting & multi-turn isolation |
| `tests/m2-commerce.test.ts` | `6/6` | Distance-based ETA, invalid coords, `maxEtaMinutes` boundary, combined filters, exact `maxPrice` boundary, veg filter on mixed menu, closed restaurant, cross-user cart & order isolation, invalid skip `409`, concurrent simulator CAS safety, simulator skipping cancelled orders |
| `tests/mcp-server.test.ts` | `7/7` | Live MCP Streamable HTTP client across all 8 tools, allergen blocks, Genie-Chat-Only & `> ₹2,000` gates |
| `tests/commerce-api.test.ts` | `12/12` | Auth, profile, addresses CRUD, overnight/closed hours, cart CRUD, forged proof & spoofed flags, token invalidation & reuse |

Live Gemini evaluation (`EVAL_LIMIT=40 EVAL_DELAY_MS=5000 npm run eval:intents`): **`38/40 PASS`** (`0 MODEL_FAIL`, `2 RATE_LIMITED_429` from Free Tier `500/day` quota).

---

## Implementation Status (Implemented vs. Planned)

| Component | Status | Notes |
| --- | --- | --- |
| Monorepo & shared TypeScript configs | **Implemented** | 7 workspaces |
| `@twiggy/database` (Prisma + Neon) | **Implemented** | 4 migrations (incl. M2 `OrderStatus`), 120 restaurants & 3,000 dishes |
| `@twiggy/guardrails` | **Implemented** | Diet, allergens, soft budget override, `> ₹2,000` gate, injection defense |
| `@twiggy/api` Express Commerce API | **Implemented** | Auth, profile, addresses, M2 search & ETA, menus, cart, orders lifecycle, simulator, group orders, SSE chat |
| Genie-Chat-Only Ordering Security | **Implemented** | Server-signed `x-genie-chat-proof`, explicit in-chat confirm + high-value gate |
| `@twiggy/mcp` Server (`/mcp`) | **Implemented** | 8 live annotated tools over Streamable HTTP with Bearer JWT |
| `@twiggy/agent` Gemini + MCP Client | **Implemented** | Streaming Vercel AI SDK v7 (`gemini-3.5-flash-lite`), `toolContextSummary`, empty-reply fallback, city lock |
| `@twiggy/web` Next.js App | **Implemented** | `/`, `/login`, `/register`, `/profile`, `/chat`, `/group`, `/group/[code]`, `/orders` (5-step live tracking) |
| **Bonus:** Browser Voice Ordering | **Implemented** | `en-IN` Web Speech API mic input + `Voice On/Off` & `Listen` TTS replay |
| **Bonus:** Hinglish Support | **Implemented** | Natural English & Hinglish chat understanding and replies |
| **Bonus:** Group Orders | **Implemented** | Shared links, auto-join, member subtotals, host Lock/Unlock, embedded Genie Chat |
| **Bonus:** Weather / Time Contextual Recs | **Implemented** | Live IST meal slots + free Open-Meteo weather picks on `/` |
| Live SSE Order Push (`/api/v1/events`) | **Planned (501)** | `/orders` auto-polls every 6s to reflect simulator updates |
| Server-Side DB Conversation History | **Planned** | Browser `localStorage` persistence is implemented; backend uses `InMemoryConversationStore` |

---

## Deployment

- **Backend & MCP (`@twiggy/api`, `@twiggy/mcp`):** Deploy on [Render](https://render.com) using [render.yaml](./render.yaml).
- **Frontend (`@twiggy/web`):** Deploy on [Vercel](https://vercel.com) with **Root Directory** set to `apps/web` and `NEXT_PUBLIC_API_URL` pointing to your deployed API service.

---

## Known Notes

- **Gemini Model:** Google's API returned HTTP `404` for `gemini-2.5-flash` on new keys; the app uses `GEMINI_MODEL` from `.env` (default `gemini-3.5-flash-lite`).
- **Original Dataset Rules:** `dataset/` files (`restaurants.json`/`.csv`, `dishes.json`/`.csv`, `intents.json`, `README.md`) are **never modified, normalized, or regenerated**. All unusual values (`spice_level: 0`, 9 closed restaurants, overnight hours `18:00-02:00`, duplicate dish names, and 8 prompt-injection descriptions) are preserved intact and handled safely in application code.
- **Security Audit Note:** `npm audit --omit=dev` flags transitive advisories in `prisma@6`, `next@15`, and `zod@3` whose automated fixes require breaking major upgrades (`prisma@8`, `next@16`, `zod@4`). Mitigations include strict Zod collection/string caps, `1mb` JSON request body limit, Helmet headers, explicit CORS allowlist, and pinned compatible SDK versions.

---

## AI Tools Usage Disclosure

Parts of Twiggy Genie (monorepo scaffolding, Prisma schema, service/UI implementation drafts, tests, and documentation) were created with AI coding tool assistance under developer direction. All code, database state, security invariants, dataset hashes, automated tests (`45/45`), and live Gemini evaluations (`38/40`, `0` model failures) were executed and verified locally.
