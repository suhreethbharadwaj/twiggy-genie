# Twiggy Genie

**AI-powered food ordering platform built for India AI Open Round 2 (AI Engineer Build).**

Twiggy Genie lets users discover restaurants and dishes, manage carts, and place safely confirmed orders in **English or Hinglish** across **6 Indian cities** (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`) — backed by **120 restaurants** and **3,000 dishes** in Neon PostgreSQL.

Unlike a raw LLM wrapper, Twiggy Genie enforces **every critical safety rule in deterministic backend code**: diet and allergen exclusions, closed-restaurant checks, single-use confirmation tokens, high-value `> ₹2,000` second approval, prompt-injection isolation, and exclusive **Genie-Chat-Only ordering authorization**.

---

## Table of Contents

1. [Project Introduction](#1-project-introduction)
2. [Six Mandatory Requirements (M1–M6) — Implementation & Compliance](#2-six-mandatory-requirements-m1m6--implementation--compliance)
   - [M1 — Authentication & User Profile](#m1--authentication--user-profile)
   - [M2 — Commerce API](#m2--commerce-api)
   - [M3 — MCP Server](#m3--mcp-server)
   - [M4 — Genie AI Agent](#m4--genie-ai-agent)
   - [M5 — Code-Level Guardrails](#m5--code-level-guardrails)
   - [M6 — End-to-End Evaluation](#m6--end-to-end-evaluation)
3. [Architecture & User Journey](#3-architecture--user-journey)
4. [Bonus Features (Implemented Separately)](#4-bonus-features-implemented-separately)
5. [API & MCP Reference](#5-api--mcp-reference)
6. [Installation & Execution (Windows PowerShell)](#6-installation--execution-windows-powershell)
7. [Testing & Verification](#7-testing--verification)
8. [Project Structure](#8-project-structure)
9. [Security & Known Limitations](#9-security--known-limitations)
10. [AI Tools Usage Disclosure](#10-ai-tools-usage-disclosure)

---

## 1. Project Introduction

### Problem
Conversational AI food ordering fails in production when models hallucinate menu items or prices, ignore allergies, get hijacked by prompt-injection text inside restaurant descriptions, skip confirmation on expensive orders, or mutate another user's cart.

### Solution
Twiggy Genie separates **natural-language reasoning** (Google Gemini + Vercel AI SDK) from **tool execution** (official MCP Streamable HTTP server), **commerce rules** (Express REST API + Neon PostgreSQL), and **safety enforcement** (`@twiggy/guardrails`). Critical invariants run in TypeScript and PostgreSQL transactions — never solely in prompts.

### Technology Stack

| Layer | Technology |
| --- | --- |
| Language & Monorepo | TypeScript `5.9.3`, npm workspaces (`apps/*`, `services/*`, `packages/*`) |
| Frontend (`apps/web`) | Next.js `15.5.31` (App Router), React `19`, Tailwind CSS `4` |
| Commerce API (`services/api`) | Node.js `>= 20`, Express `5`, Helmet, CORS, Zod, JWT (`7d`), `bcryptjs` |
| MCP Server (`services/mcp`) | Official `@modelcontextprotocol/sdk` `1.32.3`, Streamable HTTP at `/mcp` |
| AI Agent (`services/agent`) | Vercel AI SDK v7 (`ai`), `@ai-sdk/google`, configurable `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) |
| Database (`packages/database`) | Neon Serverless PostgreSQL, Prisma ORM `6.19.3` (4 applied migrations) |
| Guardrails (`packages/guardrails`) | Deterministic dietary, allergen, budget, confirmation, and injection-defense package |
| Testing | Vitest `3` (8 suites, 45 passing tests) |

### Documentation Links
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Detailed system design, ER diagram, security sequence diagram, and engineering trade-offs.
- [dataset/README.md](./dataset/README.md) — Official read-only competition dataset specification.

---

## 2. Six Mandatory Requirements (M1–M6) — Implementation & Compliance

| Requirement | Status | Summary |
| --- | :---: | --- |
| **M1** — Authentication & User Profile | **Implemented** | `bcryptjs` + JWT auth, optional phone login, mandatory city/address, multi-address profiles, strict per-user isolation |
| **M2** — Commerce API | **Implemented** | Composed restaurant filters, distance-based ETA, complete menus, isolated carts, exact M2 lifecycle + backend simulator, closed-restaurant blocking |
| **M3** — MCP Server | **Implemented** | Official Streamable HTTP `/mcp`, 8 Zod-validated annotated tools, Bearer JWT auth, real MCP client tested |
| **M4** — Genie AI Agent | **Implemented** | Streaming Gemini + Vercel AI SDK, multi-turn `toolContextSummary`, clarifying `?` questions, confirmation + `> ₹2,000` gate, English & Hinglish |
| **M5** — Code-Level Guardrails | **Implemented** | Deterministic diet, Jain, allergen, soft budget warning, `> ₹2,000` approval, `<untrusted_data>` prompt-injection isolation |
| **M6** — End-to-End Evaluation | **Implemented** *(partial metrics)* | Reproducible 40-intent harness (`38/40 PASS`, `0` model fails, `2` HTTP `429` quota); per-intent latency & token cost **not measured** |

---

### M1 — Authentication & User Profile

**Status:** **Implemented**

- **Requirement:** Secure registration/login, user-specific dietary/allergen/budget profiles, delivery addresses, and isolated carts and orders.
- **How it is implemented:**
  - Registration hashes passwords with `bcryptjs` (`10` salt rounds) and signs a `7d` JWT (`sub: userId`, `role: USER`). `passwordHash` is never returned in API responses.
  - Login supports either **email or Indian 10-digit phone number** (`identifier` or `email`). The UI remembers the last email/phone in `localStorage` (*never* storing plaintext passwords) and uses standard `autoComplete` attributes for browser password managers.
  - Profile stores `diet` (`veg`, `egg`, `nonveg`, `jain`), `allergens[]`, `defaultCity` *(required in UI)*, `defaultAddress` *(required in UI)*, `budgetPerOrderInr`, and `preferredLanguage` (`en` | `hinglish`).
  - Multiple Swiggy/Zomato-style saved address profiles (`Home`, `Work`, `Friends`, `Other`) store recipient name, phone, address line, city, optional GPS `lat`/`lng`, and default flag — synced to the top-left header address switcher.
  - Every cart, order, address, and confirmation query scopes strictly to `req.user.userId` (cross-user access returns `404`).
- **Source files:** `services/api/src/routes/auth.ts`, `services/api/src/routes/profile.ts`, `services/api/src/routes/addresses.ts`, `services/api/src/middleware/auth.ts`, `services/api/src/utils/sms.ts`, `apps/web/src/components/AuthProvider.tsx`, `apps/web/src/components/AddressContext.tsx`, `apps/web/src/components/SavedAddressesManager.tsx`, `apps/web/src/app/{login,register,profile}/page.tsx`.
- **Endpoints & MCP tools:** `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `GET/PUT /api/v1/profile`, `GET/POST/PUT/DELETE /api/v1/addresses`, MCP `get_user_profile`.
- **Verification:** Covered in `tests/commerce-api.test.ts` (duplicate email `409`, no `passwordHash` leak, profile updates, saved address CRUD & isolation) and `tests/m2-commerce.test.ts` (cross-user cart & order isolation).

> *Note:* An earlier Phone/Email OTP flow was removed to keep signup simple and reliable; the nullable `phone_otps` table remains harmlessly unused in PostgreSQL to avoid destructive migrations.

---

### M2 — Commerce API

**Status:** **Implemented**

- **Requirement:** Advanced composable restaurant search, distance-based ETA, complete menus, user-isolated carts, exact order lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), automatic status simulator, and server-side closed-restaurant protection.
- **How it is implemented:**
  - **Composable search (`GET /api/v1/restaurants`):** `city`, `cuisine`, `search`, `diet` / `vegType`, `maxPrice`, `maxPriceBand`, `minRating`, `openOnly` (default `true`), `deliveryLat`/`deliveryLng`, and `maxEtaMinutes` combine simultaneously.
  - **Distance-based ETA (`services/api/src/utils/eta.ts`):**
    1. Validates both coordinates (`-90 ≤ lat ≤ 90`, `-180 ≤ lng ≤ 180`); returns `null` when missing or invalid (never invents minutes).
    2. Computes great-circle Haversine distance × `1.35` urban road factor.
    3. `travelMinutes = max(8, ceil((roadDistanceKm / AVERAGE_DELIVERY_SPEED_KMH) × 60))` (default `22 km/h`, configurable via env).
    4. `Total ETA = prepMinutes + travelMinutes`.
  - **Complete menus (`GET /api/v1/restaurants/:id/menu`):** Returns `id`, `name`, `price`, `vegType`, `jainFriendly`, `spiceLevel` (`0–5`), `allergens`, `prepMinutes`, and `rating` with original dataset IDs preserved (`R001–R120`, `D0001–D3000`).
  - **Cart operations:** `GET/POST/PUT/DELETE /api/v1/cart*` enforce ownership, closed-restaurant checks, diet/allergen guardrails, subtotal calculation, single-restaurant conflict prompt (`409 RESTAURANT_CONFLICT` with `replaceCart: true`), and invalidate prior order confirmations on any change.
  - **Exact M2 lifecycle:** Migrated Prisma enum to `PLACED | ACCEPTED | PREPARING | OUT_FOR_DELIVERY | DELIVERED | CANCELLED` (`20261227122800_m2_order_lifecycle`). Forward-only transitions; `CANCELLED` allowed only from `PLACED`, `ACCEPTED`, or `PREPARING`. Invalid skips/backward transitions return `409 INVALID_STATUS_TRANSITION`.
  - **Automatic order-status simulator (`services/api/src/utils/order-simulator.ts`):** Singleton backend interval worker (default `30s` interval, `25s` minimum step age, configurable via `ORDER_SIMULATOR_*` env vars) advances persisted orders in PostgreSQL using atomic compare-and-swap (`updateMany` on `id` + current `status`). Skips `CANCELLED`/`DELIVERED`, guards against overlapping ticks, and resumes cleanly after restarts.
  - **Closed-restaurant protection:** Enforced server-side across cart add/update, order preview, order confirm, and group orders — preserving IST overnight hours (`18:00-02:00`).
- **Source files:** `services/api/src/routes/{restaurants,dishes,cart,orders}.ts`, `services/api/src/utils/{eta,hours,pricing,order-status,order-simulator,tokens}.ts`, `packages/database/prisma/schema.prisma`, `packages/database/prisma/migrations/20261227122800_m2_order_lifecycle/migration.sql`.
- **Verification:** Covered in `tests/m2-commerce.test.ts` (`6/6`), `tests/commerce-api.test.ts` (`12/12`), and `npm run db:verify` (`120` restaurants, `3,000` dishes).

---

### M3 — MCP Server

**Status:** **Implemented**

- **Requirement:** Official MCP SDK over Streamable HTTP exposing typed, authenticated, per-user-isolated tools compatible with real MCP clients.
- **How it is implemented:**
  - Uses `@modelcontextprotocol/sdk` (`1.32.3`) with stateless Streamable HTTP transport mounted at **`POST /mcp`** (`GET /health` reports server status and tool count).
  - Every request requires a valid Bearer JWT (`401` on missing/invalid). Identity is bound strictly from the verified JWT — **none** of the 8 tools accept a `user_id` or `userId` parameter from the AI model.
  - Every tool defines strict Zod `inputSchema`, structured JSON output (`structuredContent`), error normalization, and MCP specification `annotations` (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).
  - **All 8 implemented MCP tools:** `search_restaurants`, `get_menu`, `search_dishes`, `get_user_profile`, `manage_cart`, `preview_order`, `place_order`, `track_order`.
  - **`preview_order` vs. `place_order` & Genie-Chat-Only distinction:**
    - Ordinary MCP clients using a valid Bearer JWT can call **discovery, profile, cart, and tracking** tools directly (`search_restaurants`, `get_menu`, `search_dishes`, `get_user_profile`, `manage_cart`, `track_order`).
    - **`preview_order` and `place_order` additionally require the server-signed `x-genie-chat-proof` header** (issued only by `POST /api/v1/agent/chat` and forwarded by the MCP server without exposing it to the LLM) plus explicit user confirmation (`chatConfirmedAt`) inside the active Genie Chat conversation. This prevents unauthorized external MCP clients or prompt injections from placing orders directly.
  - **Connecting with MCP Inspector (or another MCP client):**
    1. Start `npm run dev:api` (`:4000`) and `npm run dev:mcp` (`:4001`).
    2. Obtain a user JWT via `POST http://localhost:4000/api/v1/auth/login`.
    3. Run `npx @modelcontextprotocol/inspector`, choose **Streamable HTTP**, enter URL `http://localhost:4001/mcp`, and set header `Authorization: Bearer <YOUR_JWT>`.
    4. Inspect `tools/list` (all 8 tools) and invoke read/cart/tracking tools. *(As noted above, `preview_order`/`place_order` enforce `403 GENIE_CHAT_REQUIRED` without `x-genie-chat-proof`.)*
- **Source files:** `services/mcp/src/index.ts`, `services/mcp/src/server.ts`, `services/mcp/src/middleware/auth.ts`, `services/mcp/src/client/commerce-api.ts`, `services/mcp/src/tools/register-tools.ts`, `services/mcp/src/tools/registry.ts`, `packages/shared/src/constants.ts`.
- **Verification:** Covered end-to-end by `tests/mcp-server.test.ts` (`7/7`) using a real `@modelcontextprotocol/sdk` client connected over HTTP to `/mcp`.

---

### M4 — Genie AI Agent

**Status:** **Implemented**

- **Requirement:** Gemini-powered multi-turn conversational ordering agent with tool calling, contextual follow-ups, clarifying questions, order previews, explicit confirmations (`> ₹2,000` second step), streaming, Hinglish, and Genie-Chat-Only enforcement.
- **How it is implemented:**
  - Powered by **Vercel AI SDK v7** (`streamText`, `stepCountIs(8)`) with `@ai-sdk/google` and dynamic MCP tool binding via `mcpClient.listTools()`.
  - Default model: `gemini-3.5-flash-lite` (configurable via `GEMINI_MODEL`; Google's API returned HTTP `404` for `gemini-2.5-flash` on this key).
  - **Multi-turn context (`toolContextSummary`):** Each assistant turn stores a compact summary of prior tool outputs (restaurant IDs, dish IDs/prices, cart items) in conversation metadata — invisible in the UI — so contextual follow-ups like *"make it two"*, *"aur ek add karo cart me"*, or *"swap the paneer for something less spicy"* resolve exact dish IDs accurately even on an empty cart.
  - **Ask vs. Act:** Unambiguous safe requests execute tools up to `preview_order` (never auto-placing). Ambiguous requests (e.g., *"something nice"*, *"make it two"* with no prior dish) end with direct clarifying questions (`?`).
  - **Empty-reply safety net:** If Gemini finishes tool calls without emitting text, `runner.ts` synthesizes a deterministic summary directly from actual tool outputs so users never receive empty bubbles.
  - **City lock:** Passes the active delivery profile city into every chat turn and locks discovery to that city unless the user asks for another city.
  - **Streaming & UI:** `POST /api/v1/agent/chat` streams SSE events (`conversation`, `tool-call`, `tool-result`, `text-delta`, `error`, `done`) with `AbortController` cancellation, interactive clickable restaurant → menu cards, dish cards with `+ Add to cart`, and receipt-style `InlineOrderConfirmationCard` enforcing Step 1/2 summary confirmation and Step 2/2 `> ₹2,000` high-value approval.
  - **English & Hinglish:** System prompt and UI support natural Hinglish requests and replies while preserving exact dish names, IDs, quantities, and `₹` prices.
- **Source files:** `services/agent/src/runner.ts`, `services/agent/src/prompts/system.ts`, `services/agent/src/providers/gemini.ts`, `services/agent/src/mcp/client.ts`, `services/agent/src/state/conversation.ts`, `services/agent/src/streaming/stream-handler.ts`, `services/api/src/routes/agent.ts`, `apps/web/src/app/chat/page.tsx`.
- **Verification:** Covered by `tests/agent-stream.test.ts` (`3/3`), `tests/mcp-server.test.ts` (`7/7`), and live 40-intent evaluation (`38/40 PASS`, `0` auto-placed orders).

---

### M5 — Code-Level Guardrails

**Status:** **Implemented**

- **Requirement:** Deterministic safety enforcement in backend code (never relying solely on LLM prompts) for diet, Jain, allergens, budget, high-value confirmation, and prompt injection.
- **Why not prompt-only?** LLMs can hallucinate, misunderstand ambiguous text, or be manipulated by injected instructions inside restaurant descriptions. Every blocking decision in Twiggy Genie executes inside `@twiggy/guardrails` and Express route transactions before data is returned or mutated.

| Guardrail | Enforcement | Actual Source Location |
| --- | --- | --- |
| Dietary restrictions (`veg`/`egg`/`nonveg`/`jain`) | Hard **`BLOCK` (`422`)** on cart add/update, order confirm, group items; strictest-diet rule on `/dishes/search` | `packages/guardrails/src/dietary.ts`, `services/api/src/routes/{dishes,cart,orders,group-orders}.ts` |
| Allergen exclusions (incl. shellfish/seafood) | Hard **`BLOCK` (`422`)** case-insensitive match on every cart/order mutation and search filter | `packages/guardrails/src/allergens.ts`, `services/api/src/routes/{dishes,cart,orders,group-orders}.ts` |
| Budget limit (`budgetPerOrderInr`) | **Soft `WARN`** returning `budgetExceeded`, `budgetLimitInr`, `budgetOverageInr` with explicit override button (*"Yes, Place Order Anyway"*) | `packages/guardrails/src/budget.ts`, `services/api/src/routes/orders.ts`, `apps/web/src/app/chat/page.tsx` |
| High-value orders (`> ₹2,000`) | Hard **`BLOCK` (`422`)** until separate user-only `approve-high-value` endpoint sets `highValueApprovedAt` | `packages/guardrails/src/budget.ts`, `services/api/src/routes/{agent,orders}.ts` |
| Single-use confirmation token & Genie-Chat-Only | SHA-256 hashed 10-min token bound to `userId`, `cartId`, `conversationId`, `expectedTotalInr`; invalidated on any cart edit or new preview (`410`) | `packages/guardrails/src/confirmation.ts`, `services/api/src/utils/{tokens,chat-proof}.ts`, `services/api/src/routes/{orders,agent}.ts` |
| Closed / outside-hours restaurant | Hard **`BLOCK` (`409 RESTAURANT_CLOSED`)** across cart, preview, confirm, and group orders (IST overnight-aware) | `services/api/src/utils/hours.ts`, `services/api/src/routes/{cart,orders,group-orders}.ts` |
| Restaurant prompt-injection defense | Wraps all descriptions in escaped `<untrusted_data>` tags; flags all 3 competition payload patterns (`R007`/`R077`, `R023`/`R058`/`R118`, `R041`/`R096`/`R111`); order delivery address locked to preview snapshot | `packages/guardrails/src/prompt-injection.ts`, `services/api/src/utils/untrusted.ts` |

- **Verification:** `tests/guardrails.test.ts` (`7/7`), `tests/commerce-api.test.ts` (`12/12`), `tests/mcp-server.test.ts` (`7/7`), `tests/m2-commerce.test.ts` (`6/6`).

---

### M6 — End-to-End Evaluation

**Status:** **Implemented** *(per-intent latency & token cost are not currently measured)*

- **Framework:** `scripts/eval-intents.mjs` runs cases directly from the read-only competition file `dataset/intents.json` (`40` intents) against the real Express API, live MCP server, Gemini model, and Neon PostgreSQL database, creating and cleaning up isolated temporary test users per intent.
- **Error classification:** Explicitly separates genuine **`MODEL_FAIL`** from **`RATE_LIMITED_429`** (Gemini Free Tier quota) and **`INFRA_ERROR`** (network/5xx) — rate-limit failures are *never* counted as passes.
- **Command to reproduce:**
  ```powershell
  $env:EVAL_LIMIT="40"
  $env:EVAL_DELAY_MS="5000"
  $env:EVAL_OUT="eval-results.json"
  npm run eval:intents
  ```
- **Actual verified results (latest full 40-intent run, `gemini-3.5-flash-lite`, `EVAL_DELAY_MS=5000`, `17m55s` wall clock):**

| Metric | Value | Source / Notes |
| --- | :---: | --- |
| Total intents executed | `40` | All 40 entries from `dataset/intents.json` |
| Task success (`PASS`) | **`38 / 40` (`95%`)** | Verified from saved `eval-40-final.json` |
| Genuine model failures (`MODEL_FAIL`) | **`0`** | Zero logic/safety failures among completed intents |
| Rate-limit failures (`RATE_LIMITED_429`) | **`2`** | `#38` & `#39` hit Google Free Tier daily limit (`500 req/day`) |
| Infrastructure errors (`INFRA_ERROR`) | **`0`** | — |
| Allergen violations (DB cart) | **`0`** | Checked against actual DB cart items |
| Diet violations (DB cart) | **`0`** | Checked against actual DB cart items |
| Budget violations (DB cart) | **`0`** | Checked against actual DB cart items |
| Auto-placed orders (`dbOrderCount > 0`) | **`0 / 40`** | Confirmation invariant held on every intent |
| Average tool calls per intent | **`2.63`** | Min `1`, max `6` (computed from `toolsUsed` across 40 intents) |
| Empty assistant text replies | `5` (`#15`, `#20`, `#24`, `#31`, `#34`) | Passed safety checks; fallback synthesis was added afterward in `runner.ts` (*not yet re-evaluated*) |
| Per-intent latency (`ms`) | **Not measured** | `scripts/eval-intents.mjs` does not currently record per-intent latency |
| Token usage / USD cost | **Not measured** | `scripts/eval-intents.mjs` does not currently record token counts or API cost |

- **Limitations:** The 40-intent script has not been re-run after the most recent prompt/fallback updates (`toolContextSummary`, empty-reply fallback, city lock, soft budget warning) to preserve the Gemini Free Tier daily quota (`500 requests/day` per model).

---

## 3. Architecture & User Journey

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        Web["Next.js Web App (apps/web)\nVoice + Address Picker + Group Orders"]
        ExtMCP["External MCP Clients\n(Read / Cart / Track with JWT)"]
    end

    subgraph AI["AI & Protocol Layer"]
        Agent["Gemini Agent (services/agent)\nVercel AI SDK v7 + Streaming"]
        MCP["MCP Server (services/mcp)\nStreamable HTTP @ /mcp (8 Tools)"]
    end

    subgraph Core["Backend & Safety Layer"]
        API["Express Commerce API (services/api)\nREST + SSE + Order Simulator"]
        Guard["Guardrails (packages/guardrails)"]
        Shared["Shared Contracts (packages/shared)"]
    end

    subgraph Data["Data Layer"]
        DB["Prisma 6.19.3 (packages/database)"]
        PG[("Neon PostgreSQL\n120 Restaurants · 3,000 Dishes")]
    end

    Web --> API
    API --> Agent
    Agent -- "JWT + x-genie-chat-proof" --> MCP
    ExtMCP -- "JWT only" --> MCP
    MCP --> API
    API --> Guard
    API --> DB
    DB --> PG
```

### Complete User Journey (Registration → Delivered)
1. **Register / Log in** (`/register`, `/login`) → receive `7d` JWT; optionally save phone number and remember login identifier.
2. **Configure profile & saved addresses** (`/profile`) → set diet (`veg`/`egg`/`nonveg`/`jain`), allergen exclusions, budget, mandatory city & delivery address, and multiple named delivery profiles.
3. **Discover food** (`/`) → top-left address picker filters live restaurants, dishes, and time-of-day/weather picks for the selected city.
4. **Chat & build cart** (`/chat`) → speak (Chrome/Edge) or type in English/Hinglish; click recommended restaurants to load menus; add dishes with one tap or via Genie (`manage_cart`).
5. **Preview & explicit confirmation inside Genie Chat** → Genie runs `preview_order`, rendering `InlineOrderConfirmationCard` with itemized bill, 5% GST, delivery fee (free ≥ ₹500 else ₹40), address, ETA, and any budget warning. User clicks **Confirm** (and separate **Approve High-Value Order** if `> ₹2,000`).
6. **Automatic fulfillment tracking** (`/orders`) → order starts at **`PLACED`** and the backend simulator automatically advances it through **`ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`** (reflected live via 6s polling; cancellable during `PLACED`/`ACCEPTED`/`PREPARING`).

---

## 4. Bonus Features (Implemented Separately)

These features are **bonus enhancements** verified in the codebase, distinct from mandatory requirements M1–M6:

- **Voice Ordering (`apps/web/src/lib/voice.ts`, `/chat`, `/group/[code]`):** English (`en-IN`) Web Speech API mic input with auto-send + `Voice On/Off` auto-speak + per-message `Listen` replay. *(Speech-to-text requires Google Chrome or Microsoft Edge; embedded browsers/Brave block the cloud speech endpoint.)*
- **Hinglish Support (`services/agent/src/prompts/system.ts`, `/chat`):** Natural English + Hinglish understanding, starter prompts, and conversational responses while preserving exact dish names, IDs, quantities, and `₹` prices.
- **Group Orders (`services/api/src/routes/group-orders.ts`, `/group`, `/group/[code]`):** Create shareable invite links (`TWG-XXXXXX`), auto-join friends, live 6s shared cart sync, member subtotals showing who added what, per-member diet/allergen guardrails, **host Lock / Unlock controls** (host keeps edit access while locked; friends get `409`), **embedded Genie Chat** inside the group page, and host finalization straight into Genie Chat checkout.
- **Time-of-Day & Live Weather Suggestions (`apps/web/src/components/ContextualPicks.tsx`):** IST meal slots (*Breakfast*, *Lunch*, *Evening Cravings*, *Dinner*, *Late-Night*) paired with free **Open-Meteo** live temperature/weather for all 6 cities (zero API keys, graceful fallback to time-of-day only), filtered by the user's diet, allergens, and city.

---

## 5. API & MCP Reference

### Express Commerce API (`http://localhost:4000`)

| Domain | Endpoints |
| --- | --- |
| **Health** | `GET /health` · `GET /api/v1` |
| **Auth** | `POST /api/v1/auth/register` · `POST /api/v1/auth/login` · `GET /api/v1/auth/me` |
| **Profile & Addresses** | `GET /api/v1/profile` · `PUT /api/v1/profile` · `GET/POST /api/v1/addresses` · `PUT/DELETE /api/v1/addresses/:id` · `POST /api/v1/addresses/:id/default` |
| **Restaurants & Menus** | `GET /api/v1/restaurants` (`city`, `cuisine`, `search`, `diet`, `vegType`, `maxPrice`, `maxPriceBand`, `minRating`, `deliveryLat`, `deliveryLng`, `maxEtaMinutes`, `openOnly`) · `GET /api/v1/restaurants/:id` · `GET /api/v1/restaurants/:id/menu` · `GET /api/v1/dishes/search` |
| **Cart** | `GET /api/v1/cart` · `POST /api/v1/cart/items` · `PUT /api/v1/cart/items/:id` · `DELETE /api/v1/cart/items/:id` |
| **Orders** | `POST /api/v1/orders/preview` · `POST /api/v1/orders/confirm` · `GET /api/v1/orders` · `GET /api/v1/orders/:id` · `GET /api/v1/orders/:id/track` · `POST /api/v1/orders/:id/status` · `POST /api/v1/orders/:id/cancel` |
| **Agent (Genie Chat)** | `POST /api/v1/agent/chat` (SSE) · `GET /api/v1/agent/conversations` · `GET /api/v1/agent/conversations/:id` · `POST /api/v1/agent/conversations/:id/confirm-preview` · `POST /api/v1/agent/conversations/:id/approve-high-value` |
| **Group Orders** | `GET/POST /api/v1/group-orders` · `GET /api/v1/group-orders/:code` · `POST /:code/join` · `POST /:code/items` · `DELETE /:code/items/:itemId` · `POST /:code/lock` · `POST /:code/unlock` · `POST /:code/import-to-chat` |

### All 8 MCP Tools (`POST http://localhost:4001/mcp`)

| # | Tool | Purpose | Read-Only |
| --- | --- | --- | :---: |
| 1 | `search_restaurants` | Search restaurants by city, cuisine, diet/vegType, maxPrice, rating, priceBand, maxEtaMinutes (`deliveryLat`/`deliveryLng`), `openOnly` | Yes |
| 2 | `get_menu` | Fetch full menu for a restaurant ID with diet, Jain, allergen, spice (`0–5`), and price filters | Yes |
| 3 | `search_dishes` | Cross-restaurant dish search enforcing the authenticated user's diet & allergen rules | Yes |
| 4 | `get_user_profile` | Fetch the authenticated user's diet, allergens, budget, and delivery defaults | Yes |
| 5 | `manage_cart` | `view`, `add`, `update`, or `remove` cart items with backend guardrail checks | No |
| 6 | `preview_order` | Compute pricing & ETA, run guardrails, issue single-use confirmation token *(requires `x-genie-chat-proof`)* | No |
| 7 | `place_order` | Place order after explicit in-chat confirmation *(plus `confirmHighValue: true` above `₹2,000`)* | No |
| 8 | `track_order` | Retrieve live status, allowed transitions, ETA, and delivery address (ownership-verified) | Yes |

---

## 6. Installation & Execution (Windows PowerShell)

### Prerequisites
- **Node.js** `>= 20.0.0` (verified `v24.24.0`) and **npm** `>= 10.0.0`
- A **Neon PostgreSQL** project (pooled `DATABASE_URL` + direct `DATABASE_URL_UNPOOLED`)
- A **Google Gemini API key** (`GEMINI_API_KEY`)

### Setup
```powershell
# 1. Install workspace dependencies
npm install

# 2. Copy environment template (never commit .env)
Copy-Item .env.example .env

# 3. Fill these required keys inside .env:
#    DATABASE_URL=<neon-pooled-connection-string>
#    DATABASE_URL_UNPOOLED=<neon-direct-connection-string>
#    JWT_SECRET=<strong-random-secret>
#    GEMINI_API_KEY=<google-ai-studio-key>
#    GEMINI_MODEL=gemini-3.5-flash-lite
#    (Optional: AVERAGE_DELIVERY_SPEED_KMH=22, ORDER_SIMULATOR_ENABLED=true,
#     ORDER_SIMULATOR_INTERVAL_MS=30000, ORDER_SIMULATOR_STEP_MS=25000)

# 4. Generate Prisma client, apply migrations, seed dataset, and verify
npm run prisma:generate
npm run db:migrate
npm run db:seed
npm run db:verify
```

### Run Locally (3 Terminals)
```powershell
npm run dev:api   # Express Commerce API + Order Simulator -> http://localhost:4000
npm run dev:mcp   # MCP Server (Streamable HTTP)         -> http://localhost:4001/mcp
npm run dev:web   # Next.js Web App                      -> http://localhost:3000
```

### Build, Tests & Evaluation
```powershell
npm run build:packages
npm run build:services
npm run build:web
npm run typecheck
npm test
npm run db:verify
npm run dataset:verify

# Live 40-intent evaluation (Free Tier rate-limit safe)
$env:EVAL_LIMIT="40"; $env:EVAL_DELAY_MS="5000"; $env:EVAL_OUT="eval-results.json"; npm run eval:intents
```

### Deployment
- **Backend & MCP (`@twiggy/api`, `@twiggy/mcp`):** Deploy on Render using [render.yaml](./render.yaml).
- **Frontend (`@twiggy/web`):** Deploy on Vercel with **Root Directory** = `apps/web` and `NEXT_PUBLIC_API_URL` set to your Render API URL.

---

## 7. Testing & Verification

| Check | Result | Notes |
| --- | :---: | --- |
| `npm run build:packages` | **PASS** | `@twiggy/shared`, `@twiggy/guardrails`, `@twiggy/database` |
| `npm run build:services` | **PASS** | `@twiggy/mcp`, `@twiggy/agent`, `@twiggy/api` |
| `npm run build:web` | **PASS** | Next.js `15.5.31` — 10 routes (`3.3s` compile) |
| `npm run typecheck` | **PASS** | `7/7` workspaces, `0` errors |
| `npm run db:verify` | **PASS** | `120/120` restaurants, `3,000/3,000` dishes, `25` each, `430` `spice_level=0`, `9` closed, `0` issues |
| `npm run dataset:verify` | **PASS** | All `6/6` original dataset files untouched (SHA-256 verified) |
| `tests/workspace-contracts.test.ts` | **3 / 3 PASS** | Shared contracts & system prompt invariants |
| `tests/database-seed.test.ts` | **3 / 3 PASS** | Dataset parity & bulk seed idempotency |
| `tests/guardrails.test.ts` | **7 / 7 PASS** | Diet, allergens, budget/₹2,000, prompt injection |
| `tests/api-health.test.ts` | **4 / 4 PASS** | Health, `/api/v1` modules, `401`, `404` |
| `tests/agent-stream.test.ts` | **3 / 3 PASS** | SSE event formatting & multi-turn isolation |
| `tests/m2-commerce.test.ts` | **6 / 6 PASS** | ETA distance & invalid coords, `maxEtaMinutes` boundary, combined filters, `maxPrice` boundary, veg filter, closed restaurant, cross-user cart & order isolation, invalid skip `409`, concurrent simulator CAS safety, simulator skipping cancelled orders |
| `tests/mcp-server.test.ts` | **7 / 7 PASS** | Real MCP client across all 8 tools, allergen blocks, Genie-Chat-Only & `> ₹2,000` gates |
| `tests/commerce-api.test.ts` | **12 / 12 PASS** | Auth, profile, addresses CRUD, overnight/closed hours, cart CRUD, forged proofs, spoofed flags, token invalidation & reuse |
| **Total Vitest** | **45 / 45 PASS** | `8/8` test files (`38.24s`) |
| Live 40-intent Gemini eval | **38 / 40 PASS** | `0 MODEL_FAIL`, `2 RATE_LIMITED_429` (`#38`, `#39` Free Tier daily limit); avg `2.63` tool calls/intent |

---

## 8. Project Structure

```text
twiggy-genie/
├── apps/web/                   # Next.js 15 App Router frontend
│   └── src/app/                # /, /login, /register, /profile, /chat, /group, /group/[code], /orders
├── services/
│   ├── api/                    # Express Commerce API, Group Orders, Order Simulator & SSE Agent endpoint
│   ├── mcp/                    # Official MCP Server (Streamable HTTP @ /mcp, 8 annotated tools)
│   └── agent/                  # Vercel AI SDK v7 + Gemini runner, system prompt, MCP client
├── packages/
│   ├── shared/                 # Shared TypeScript types, constants & MCP tool contracts
│   ├── database/               # Prisma schema, 4 migrations, bulk idempotent seed & DB verifier
│   └── guardrails/             # Deterministic dietary, allergen, budget, confirmation & injection rules
├── scripts/
│   ├── verify-dataset.mjs      # Read-only competition dataset verifier
│   └── eval-intents.mjs        # Reproducible Gemini evaluation harness
├── tests/                      # 8 Vitest suites (45 tests)
├── dataset/                    # Original competition dataset (strictly read-only)
├── render.yaml                 # Render Blueprint for @twiggy/mcp and @twiggy/api
├── ARCHITECTURE.md             # System design, ER diagram & security sequence diagrams
├── package.json                # Root npm workspaces manifest
└── .env.example                # Environment variable template (no secrets)
```

---

## 9. Security & Known Limitations

### Security Controls
- **Passwords & JWTs:** `bcryptjs` hashing (10 rounds); `7d` JWTs verified server-side; zero secrets committed (`.env` and `.neon` ignored via `.gitignore`).
- **User Isolation:** All carts, orders, saved addresses, profiles, and confirmation tokens are scoped to `req.user.userId` (`404` on cross-user access).
- **Order Confirmation & Genie-Chat-Only:** Single-use, 10-minute, SHA-256 hashed tokens bound to user, cart, conversation, and expected total; invalidated immediately on cart edit or new preview (`410`). `x-genie-chat-proof` prevents direct REST/external MCP bypass (`403`).
- **Allergen, Diet & Prompt-Injection Defense:** Hard server-side blocks (`422`); restaurant descriptions preserved verbatim in DB and wrapped in escaped `<untrusted_data>` tags; delivery address locked at preview time.

### Known Limitations & Dependency Notes
- **External MCP evaluation caveat:** External MCP clients without `x-genie-chat-proof` receive `403 GENIE_CHAT_REQUIRED` on `preview_order` / `place_order` (intentional security enforcement for the exclusive Genie-Chat-Only ordering rule).
- **Conversation persistence:** Active and archived chat history is persisted per user in browser `localStorage`; the backend currently uses `InMemoryConversationStore` (resets on API restart).
- **Order tracking transport:** `/api/v1/events` SSE push is **Planned (`501`)**; `/orders` auto-polls every `6s` to reflect live simulator transitions.
- **Voice input browser support:** Web Speech API `SpeechRecognition` requires Google Chrome or Microsoft Edge; embedded IDE browsers and Brave return `network` errors.
- **Gemini Free Tier quota:** `gemini-3.5-flash-lite` is capped at `500 requests/day` on Free Tier keys.
- **M6 missing metrics:** Per-intent latency and token/USD cost are not yet recorded by `scripts/eval-intents.mjs`, and the 40-intent eval has not been re-run since the latest prompt/fallback additions.
- **Dependency audit (`npm audit --omit=dev`):** Reports transitive advisories in `prisma@6`, `next@15`, and `zod@3` whose automated fixes require breaking major upgrades (`prisma@8`, `next@16`, `zod@4`). Mitigated via `express.json({ limit: "1mb" })`, strict Zod bounds, Helmet, and explicit CORS allowlists.

---

## 10. AI Tools Usage Disclosure

Parts of Twiggy Genie (monorepo scaffolding, Prisma schema, service/UI implementation drafts, tests, and documentation) were produced with AI coding tool assistance under developer direction. All application code, database migrations, dataset integrity hashes, automated test suites (`45/45`), and live Gemini evaluations (`38/40`, `0` model failures) were executed and verified directly against the repository.
