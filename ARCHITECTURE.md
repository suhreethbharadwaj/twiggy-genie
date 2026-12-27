# Twiggy Genie — System Architecture

> **Release Status Notice:** This document reflects the **current implemented competition product** (Core M2 Commerce API, 8 MCP tools, Genie Chat, and all 4 bonus features) and clearly labels remaining **Planned** items.

---

## 1. Overall Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        Web["Next.js Web App (apps/web)"]
        ExtMCP["External MCP Clients (Read/Cart Only without Chat Proof)"]
        Voice["Browser Web Speech API (Implemented)"]
    end

    subgraph AI["AI & Protocol Layer"]
        Agent["AI Agent (services/agent)\nVercel AI SDK v7 + Gemini"]
        MCP["MCP Server (services/mcp)\nStreamable HTTP @ /mcp (8 Live Tools)"]
    end

    subgraph Core["Backend & Safety Layer"]
        API["Express Commerce API (services/api)\nREST + SSE + Auth + Chat Proof"]
        Guard["Guardrails (packages/guardrails)\nDeterministic Safety Rules"]
        Shared["Shared Contracts (packages/shared)\nDomain Types & MCP Tool Names"]
    end

    subgraph Data["Data Layer"]
        DBPkg["Database Package (packages/database)\nPrisma 6.19.3 (13 Models)"]
        PG[("Neon PostgreSQL\n120 Restaurants / 3,000 Dishes")]
        Dataset[("dataset/ (Read-Only Competition Files)")]
    end

    Voice --> Web
    Web --> API
    API --> Agent
    Agent -- "JWT + x-genie-chat-proof" --> MCP
    ExtMCP -- "JWT only (order preview blocked 403)" --> MCP
    MCP --> API
    API --> Guard
    Agent --> Guard
    API --> DBPkg
    DBPkg --> PG
    Dataset -. "Bulk Idempotent Seed" .-> DBPkg
```

---

## 2. Component Status

| Package | Path | Status | Key Responsibilities |
| --- | --- | --- | --- |
| `@twiggy/web` | `apps/web` | **Implemented** | `/`, `/login`, `/register`, `/profile` (mandatory city/address + saved addresses), `/chat` (streaming + voice + history + inline confirmation), `/group` & `/group/[code]` (live group orders + Lock/Unlock + embedded Genie Chat), `/orders` (5-step live tracking) |
| `@twiggy/api` | `services/api` | **Implemented** | Auth (`bcryptjs` + JWT, email/phone), profile, saved addresses, M2 restaurant search & distance ETA, menus, dish search, cart, M2 orders lifecycle, **automatic order-status simulator**, group orders, SSE agent chat, explicit in-chat confirmation endpoints |
| `@twiggy/mcp` | `services/mcp` | **Implemented** | Stateless Streamable HTTP `/mcp`, strict Bearer JWT auth, `x-genie-chat-proof` forwarding, 8 live annotated tools |
| `@twiggy/agent` | `services/agent` | **Implemented** | Dynamic MCP tool binding via `listTools()`, Vercel AI SDK v7 `streamText`, configurable `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), `toolContextSummary`, empty-reply fallback, city lock, multi-turn `InMemoryConversationStore` |
| `@twiggy/shared` | `packages/shared` | **Implemented** | Domain interfaces, constants (M2 `ORDER_STATUS_VALUES`), 8 `MCP_TOOL_NAMES` contracts |
| `@twiggy/database` | `packages/database` | **Implemented** | 13+ Prisma models (`PhoneOtp` added), 4 applied migrations (incl. M2 `OrderStatus`), bulk upsert seed (`~2.2s`), DB verifier |
| `@twiggy/guardrails` | `packages/guardrails` | **Implemented** | Dietary, allergen, soft budget warning (`WARN`), `> ₹2,000` second approval (`BLOCK`), confirmation, and prompt-injection checks |

---

## 3. Genie-Chat-Only Ordering Security Invariant

Order placement is enforced **exclusively inside Genie Chat** at the backend layer — hiding UI buttons is never relied upon as the security boundary:

```mermaid
sequenceDiagram
    participant User
    participant Web as Next.js /chat
    participant API as Express API
    participant Agent as Gemini Agent
    participant MCP as MCP Server (/mcp)
    participant DB as Neon PostgreSQL

    User->>Web: Request order preview in chat
    Web->>API: POST /api/v1/agent/chat (Bearer JWT)
    API->>API: Sign short-lived x-genie-chat-proof (userId + conversationId)
    API->>Agent: streamGenieChat(genieChatProof)
    Agent->>MCP: POST /mcp (JWT + x-genie-chat-proof) -> preview_order
    MCP->>API: POST /api/v1/orders/preview (JWT + x-genie-chat-proof)
    API->>DB: Invalidate prior unconsumed tokens; create OrderConfirmation (chatConfirmedAt = null)
    API-->>Web: SSE tool-result renders InlineOrderConfirmationCard

    User->>Web: Click "Confirm Order Summary"
    Web->>API: POST /api/v1/agent/conversations/:id/confirm-preview (user-only, NOT an MCP tool)
    API->>DB: Set chatConfirmedAt = NOW()

    opt Total > ₹2,000
        User->>Web: Click separate "Approve High-Value Order"
        Web->>API: POST /api/v1/agent/conversations/:id/approve-high-value (user-only, NOT an MCP tool)
        API->>DB: Set highValueApprovedAt = NOW()
    end

    Web->>API: POST /api/v1/orders/confirm (token + conversationId)
    API->>DB: Atomic tx: verify user, channel="genie_chat", conversationId, cartId, total, chatConfirmedAt, highValueApprovedAt, unconsumed, unexpired
    API->>DB: Claim token (consumedAt), create Order, clear cart
```

**Guaranteed rejections:**
- Direct REST / external MCP `preview_order` without valid server-signed `x-genie-chat-proof` → `403 GENIE_CHAT_REQUIRED`
- Forged proof or spoofed flags (`isGenieChat=true`, `source="genie_chat"`) → `403 GENIE_CHAT_REQUIRED`
- Premature `place_order` / `confirm` before explicit user click inside Genie Chat → `403 EXPLICIT_CHAT_CONFIRMATION_REQUIRED`
- Mismatched `conversationId` → `403 CONVERSATION_MISMATCH`
- Cross-user access to carts, orders, addresses, or confirmation tokens → `404`
- Reused confirmation token → `409 TOKEN_ALREADY_USED`
- Cart edit (`POST`/`PUT`/`DELETE /cart/items`) or new preview → immediately expires previous unconsumed confirmation tokens (`410 CONFIRMATION_EXPIRED`)
- Unapproved order `> ₹2,000` → `422 HIGH_VALUE_CONFIRMATION_REQUIRED` (token remains unconsumed until explicitly approved)

---

## 4. Eight Live MCP Tools (`services/mcp`)

| # | Tool Name | Commerce API Endpoint | Notes |
| --- | --- | --- | --- |
| 1 | `search_restaurants` | `GET /api/v1/restaurants` | City, cuisine, `diet`/`vegType`, `maxPrice`, `minRating`, `maxPriceBand`, `maxEtaMinutes`, `deliveryLat`/`deliveryLng`, `openOnly`, IST overnight hours |
| 2 | `get_menu` | `GET /api/v1/restaurants/:id/menu` | Diet, Jain, allergens, spice (`0..5`), price, `<untrusted_data>` wrapping |
| 3 | `search_dishes` | `GET /api/v1/dishes/search` | Cross-restaurant search; cannot loosen authenticated user's diet/allergens |
| 4 | `get_user_profile` | `GET /api/v1/profile` | Diet, allergens, defaults; never leaks `passwordHash` or secrets |
| 5 | `manage_cart` | `GET/POST/PUT/DELETE /api/v1/cart*` | `view`, `add`, `update`, `remove`; invalidates prior order previews |
| 6 | `preview_order` | `POST /api/v1/orders/preview` | Requires `x-genie-chat-proof`; never places an order |
| 7 | `place_order` | `POST /api/v1/orders/confirm` | Requires explicit in-chat confirmation + high-value gate above ₹2,000 |
| 8 | `track_order` | `GET /api/v1/orders/:id/track` | Ownership-verified status, allowed transitions, ETA |

*(None of the tool schemas accept `user_id` or `userId` from the AI model.)*

---

## 5. Database Schema (13 Prisma Models)

Migrations applied on Neon PostgreSQL (`soft-pine-71749434`):
- `20261224055143_init`
- `20261224144519_genie_chat_only_and_saved_addresses`
- `20261227072600_add_phone_otp_auth`
- `20261227122800_m2_order_lifecycle` (migrated `OrderStatus` to `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`)

```mermaid
erDiagram
    User ||--o| UserProfile : has
    User ||--o{ UserPreference : has
    User ||--o{ SavedAddress : saves
    User ||--o{ Cart : owns
    User ||--o{ Order : places
    User ||--o{ OrderConfirmation : confirms
    User ||--o{ GroupOrder : hosts
    User ||--o{ GroupOrderMember : joins

    Restaurant ||--o{ Dish : serves
    Restaurant ||--o{ Cart : scoped_to
    Restaurant ||--o{ Order : fulfills
    Restaurant ||--o{ GroupOrder : targets

    Cart ||--o{ CartItem : contains
    Cart ||--o{ OrderConfirmation : binds
    Dish ||--o{ CartItem : referenced_by

    Order ||--o{ OrderItem : contains
    Order ||--o| OrderConfirmation : verified_by
    Dish ||--o{ OrderItem : snapshotted_in

    GroupOrder ||--o{ GroupOrderMember : includes
    GroupOrder ||--o{ Cart : groups
    GroupOrder ||--o{ Order : produces
```

**Dataset preservation invariants:** Original string IDs `R001`–`R120` and `D0001`–`D3000` are primary keys; `spiceLevel` stores `0..5` (preserving 430 dishes with `0`); 882 duplicate dish-name rows are kept distinct by ID; overnight `openHours` (`18:00-02:00`) and 9 closed restaurants are preserved; raw prompt-injection descriptions are preserved untouched.

---

## 6. Guardrails & Prompt-Injection Defense

All critical safety checks run in deterministic backend code (`@twiggy/guardrails` + `services/api`):
1. **Dietary (`dietary.ts`):** Blocks `nonveg` for `veg`/`egg`, blocks `egg`/`nonveg` for `veg`, blocks non-`jainFriendly` for `jain`.
2. **Allergens (`allergens.ts`):** Case-insensitive block on excluded allergens.
3. **Budget & High-Value (`budget.ts`):** Soft warning (`WARN`) when total exceeds `budgetPerOrderInr` (allows explicit override in Genie Chat) and hard block (`BLOCK`) requiring second approval above `₹2,000`.
4. **Availability (`hours.ts`):** Evaluates `isOpen` and IST standard/overnight hours (`18:00-02:00`).
5. **Prompt Injection (`prompt-injection.ts`):** Wraps all restaurant descriptions inside `<untrusted_data source="restaurant_Rxxx">...</untrusted_data>` tags (escaping closing tags) and detects known payloads (`R007`/`R077`, `R023`/`R058`/`R118`, `R041`/`R096`/`R111`).
6. **Honest ETA (`eta.ts`):** Returns `null` when delivery or restaurant coordinates are missing/invalid; computes Haversine × `1.35` road factor at configurable `AVERAGE_DELIVERY_SPEED_KMH` (default `22 km/h`) + `prepMinutes`.
7. **M2 Lifecycle & Simulator (`order-status.ts`, `order-simulator.ts`):** Forward-only `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (`CANCELLED` allowed from `PLACED`/`ACCEPTED`/`PREPARING`). Singleton background simulator uses atomic compare-and-swap `updateMany` so concurrent workers never double-advance an order.

---

## 7. Streaming, Bonuses & Remaining Planned Items

- **Implemented:**
  - SSE chat streaming (`POST /api/v1/agent/chat`) emitting `conversation`, `tool-call`, `tool-result`, `text-delta`, `error`, and `done` events with `AbortController` cancellation.
  - Natural English & Hinglish understanding and response matching (**Bonus 2**).
  - Browser Web Speech API Voice Ordering (`en-IN` mic in + `Voice On/Off` & `Listen` TTS out) (**Bonus 1**).
  - Group Orders (`/api/v1/group-orders`, `/group`, `/group/[code]`) with shared invite links, member subtotals, per-member guardrails, host Lock/Unlock, embedded Genie Chat, and checkout import (**Bonus 3**).
  - Time-of-Day & Live Weather Picks on `/` using IST meal slots + free Open-Meteo API (**Bonus 4**).
  - Live `activeModel` endpoint exposure on `GET /api/v1` so the UI never displays stale hardcoded model names.
- **Planned (NOT yet implemented):**
  - **SSE Order Status Push:** `/api/v1/events` (route returns `501`; `/orders` auto-polls every 6s today).
  - **Server-Side Durable Conversation Storage:** Moving `InMemoryConversationStore` to PostgreSQL (browser `localStorage` chat history is implemented today).

---

## 8. Key Engineering Trade-offs

- **npm workspaces over Turborepo/pnpm:** Simpler local tooling with clear package boundaries.
- **Stateless Streamable HTTP MCP:** Clean horizontal scaling with strict per-request identity binding.
- **Pooled + Direct Neon URLs:** `DATABASE_URL` for runtime pooling, `DATABASE_URL_UNPOOLED` for Prisma Migrate.
- **Interactive tx timeout tuned (`20s` confirm, `15s` cart/cancel, `10s` maxWait):** Prevents false `5,000ms` expirations over remote `aws-ap-southeast-1` Neon latency.
- **`bcryptjs` over native `bcrypt`:** Exact bcrypt hashing format with zero Windows Node 24 native compilation failures.
- **Pinned stable major versions (`prisma@6`, `next@15`, `zod@3`):** Verified peer compatibility across `@modelcontextprotocol/sdk@1.32.3` and Vercel AI SDK v7; avoids breaking `npm audit fix --force` upgrades.
