# Plan: AI Privacy Proxy — Full Product Architecture

## Context

Build a **SaaS product with a local agent** that acts as a universal AI privacy proxy. The product sits between users and any top-tier AI model (OpenAI, Anthropic, Gemini, etc.), automatically detecting and obfuscating all PII and business-proprietary data before it reaches the cloud AI, then de-obfuscating the response before returning it to the user.

**Core value prop**: Companies can use frontier AI models for any task (chat, slides, docs, code, analysis) without leaking sensitive data. A local LLM (via Ollama) handles the intelligence of detecting what's sensitive — no cloud AI ever sees real data.

**Key workflow example**: User asks "Build a slide deck for this dataset" → local agent detects & obfuscates proprietary data → obfuscated request sent to cloud AI → slides built with placeholder tokens → local agent replaces tokens with original strings → user gets slides with real data, but the cloud AI never saw it.

## Product Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    SaaS Web App                         │
│  (Next.js on Vercel/Edge + Supabase)                   │
│                                                         │
│  ┌──────────┐  ┌──────────┐  ┌───────────────────────┐ │
│  │ Auth &   │  │ Team     │  │ Dashboard             │ │
│  │ Billing  │  │ Mgmt     │  │ (usage, audit, config)│ │
│  │          │  │          │  │                       │ │
│  └──────────┘  └──────────┘  └───────────────────────┘ │
│                                                         │
│  ┌──────────────────────────────────────────────────┐   │
│  │ AI Proxy API (Edge Functions)                    │   │
│  │ - Receives requests from users/apps              │   │
│  │ - Routes obfuscation to local agent or cloud     │   │
│  │ - Forwards obfuscated request to target AI       │   │
│  │ - De-obfuscates response                         │   │
│  └──────────────────────────────────────────────────┘   │
│                                                         │
│  ┌──────────────────────────────────────────────────┐   │
│  │ Supabase (Remote DB)                             │   │
│  │ - User/team accounts                             │   │
│  │ - Shared obfuscation mappings (team keyword DB)  │   │
│  │ - Audit logs                                     │   │
│  │ - Usage tracking                                 │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────┬───────────────────────────────────────┘
                  │ WebSocket / REST
                  │
┌─────────────────▼───────────────────────────────────────┐
│              Local Agent (on user's machine)             │
│                                                         │
│  ┌──────────────────────────────────────────────────┐   │
│  │ Obfuscation Engine                               │   │
│  │ - Pass 1: Heuristic detection (regex, patterns)  │   │
│  │ - Pass 2: LLM detection (via Ollama)             │   │
│  │ - Token assignment & substitution                │   │
│  │ - De-obfuscation / hydration                     │   │
│  └──────────────────────────────────────────────────┘   │
│                                                         │
│  ┌──────────┐  ┌──────────┐  ┌───────────────────────┐ │
│  │ Ollama   │  │ SQLite   │  │ Local API Server      │ │
│  │ (LLM)    │  │ (local   │  │ (Express/Fastify)     │ │
│  │          │  │  keyword  │  │ - localhost endpoints  │ │
│  │          │  │  DB)     │  │ - WebSocket to cloud   │ │
│  └──────────┘  └──────────┘  └───────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

## Operating Modes

### Mode 1: Fully Local (Standalone)
- User runs local agent only, no cloud connection
- Local agent exposes OpenAI-compatible API on localhost
- Apps point to `http://localhost:PORT/v1/...` instead of `api.openai.com`
- Agent obfuscates → forwards to real AI API → de-obfuscates → returns
- All keyword mappings stored in local SQLite
- No account needed, free to use

### Mode 2: Cloud-Connected (Team/Enterprise)
- Local agent connects to SaaS backend via WebSocket
- Shared keyword DB in Supabase (team members see consistent mappings)
- Audit trail in cloud (who queried what, obfuscation stats — no raw data)
- Admin dashboard for policy management
- Can route through cloud proxy if local agent is offline (obfuscation happens server-side with user's encryption key)

### Mode 3: Cloud-Only (No Local Agent)
- For users who can't install a local agent
- Obfuscation happens in Edge Functions using heuristic engine only (no LLM detection)
- Less comprehensive but still useful — covers PII, names, accounts
- Keyword DB in Supabase per-user

## Tech Stack

| Component | Technology | Rationale |
|-----------|-----------|-----------|
| Web App Frontend | Next.js + TypeScript + Tailwind | SSR, API routes, modern React |
| Backend API | Supabase Edge Functions (Deno) | Serverless, scales automatically, co-located with DB |
| Database (Cloud) | Supabase PostgreSQL | Teams, auth, shared mappings, audit |
| Database (Local) | SQLite (better-sqlite3) | Fast, zero-config, local keyword DB |
| Local Agent | Node.js + Express/Fastify | Runs as background service on user's machine |
| Local LLM | Ollama | Most popular local LLM runner, simple REST API |
| Auth | Supabase Auth | Built-in, supports SSO/SAML for enterprise |
| Real-time | Supabase Realtime + WebSocket | Agent ↔ cloud sync |
| Hosting | Vercel (web app) + Supabase (backend) | Edge-optimized, global |

## Core Components — Detailed Design

### 1. Obfuscation Engine (shared between local agent and cloud)

The engine is the heart of the product. It's a TypeScript module that can run in both Node.js (local agent) and Deno (Edge Functions).

**Entity Types:**
```typescript
type EntityType =
  | 'PERSON'         // People's names
  | 'ORG'            // Companies, organizations
  | 'PRODUCT'        // Product/service names
  | 'PROJECT'        // Internal project codenames
  | 'COMPETITOR'     // Competitor names/products
  | 'INTERNAL_TERM'  // Internal jargon, acronyms
  | 'FINANCIAL'      // Specific financial figures
  | 'GEOGRAPHY'      // Locations, regions
  | 'EMAIL'          // Email addresses
  | 'PHONE'          // Phone numbers
  | 'URL'            // URLs/domains
  | 'DATE'           // Specific dates (optional — configurable)
  | 'CUSTOM';        // User-defined category
```

**Token Format:** `[TYPE_NNN]` (e.g., `[PERSON_001]`, `[ORG_042]`)

**Detection Pipeline:**
1. **Heuristic Pass** — Regex patterns for emails, phones, URLs, dates; NER-style patterns for names; known entity lookups from keyword DB
2. **LLM Pass** (local agent only) — Send text + already-detected entities to Ollama; LLM identifies everything the heuristics missed
3. **Merge & Deduplicate** — Combine results, resolve overlaps (longest match wins)
4. **Token Assignment** — Look up existing mapping or create new one
5. **Substitution** — Replace entities in text with tokens

**De-obfuscation:**
- Simple string replacement: `[PERSON_001]` → "John Smith"
- Works on any output format: text, JSON, HTML, Markdown, code
- For structured output (slides, docs): parse structure, walk all string values, replace tokens

### 2. Local Agent

**Installation**: Distributed as a cross-platform Node.js app (npm package or standalone binary via `pkg`).

```
npm install -g @privacyproxy/agent
privacy-agent start
```

**Components:**
- **HTTP Server** (Express/Fastify on localhost, configurable port, default 8787)
- **WebSocket Client** (optional connection to cloud backend)
- **Ollama Client** (HTTP calls to local Ollama instance)
- **SQLite Store** (keyword mappings, settings, cache)
- **Obfuscation Engine** (core logic, shared module)

**API Surface (OpenAI-compatible):**
```
POST /v1/chat/completions     → Proxies to OpenAI/Anthropic/Gemini
POST /v1/completions          → Proxies to OpenAI/Anthropic/Gemini
POST /v1/embeddings           → Proxies to target provider
POST /v1/images/generations   → Proxies to target provider

GET  /health                  → Agent health + Ollama status
GET  /config                  → Current configuration
POST /config                  → Update configuration
GET  /mappings                → View current keyword DB
POST /obfuscate               → Obfuscate text (standalone, no AI call)
POST /deobfuscate             → De-obfuscate text
```

**Request Flow:**
```
App sends request to localhost:8787/v1/chat/completions
    │
    ▼
Agent extracts text content from request body
    │
    ▼
Obfuscation Engine runs (heuristic + LLM passes)
    │
    ▼
Agent rebuilds request with obfuscated text
    │
    ▼
Agent forwards to real AI provider (using user's API key)
    │
    ▼
Agent receives response
    │
    ▼
Agent de-obfuscates all text in response
    │
    ▼
Agent returns de-obfuscated response to app
```

**Multi-Provider Routing:**
The agent determines the target AI provider from:
1. Request header: `X-Target-Provider: openai|anthropic|gemini|custom`
2. Config default provider
3. Auto-detect from request format

**Provider Adapters:**
```typescript
interface AIProviderAdapter {
  name: string;
  baseUrl: string;
  transformRequest(obfuscatedReq: any): any;   // Adapt to provider's API format
  transformResponse(providerRes: any): any;     // Normalize response
  extractTextFromRequest(req: any): string[];   // Get all text fields
  injectTextIntoResponse(res: any, deobfuscatedTexts: Map<string, string>): any;
}
```

Built-in adapters: OpenAI, Anthropic, Google Gemini. Extensible for custom providers.

### 3. SaaS Web App

**Pages:**
- `/` — Landing page, product info
- `/dashboard` — Main dashboard (usage stats, recent queries, obfuscation metrics)
- `/settings` — AI provider API keys, obfuscation preferences, agent config
- `/team` — Team management (invite members, assign roles)
- `/mappings` — Browse/manage shared keyword database
- `/audit` — Audit log (query history, obfuscation details — no raw data)
- `/policies` — Obfuscation policies (what to detect, custom entity types, exclusions)
- `/agent` — Agent download, setup instructions, connection status

**Supabase Schema:**

```sql
-- Users & Teams
CREATE TABLE teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  plan TEXT DEFAULT 'free',  -- free, pro, enterprise
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE team_members (
  team_id UUID REFERENCES teams(id),
  user_id UUID REFERENCES auth.users(id),
  role TEXT DEFAULT 'member',  -- admin, member
  PRIMARY KEY (team_id, user_id)
);

-- Shared Keyword Mappings (Team Level)
CREATE TABLE obfuscation_mappings (
  id BIGSERIAL PRIMARY KEY,
  team_id UUID REFERENCES teams(id),
  entity_type TEXT NOT NULL,
  original_value TEXT NOT NULL,
  obfuscated_token TEXT NOT NULL,
  detected_by TEXT DEFAULT 'heuristic',  -- heuristic, llm, manual
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(team_id, entity_type, original_value)
);

-- Obfuscation Policies
CREATE TABLE policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id),
  name TEXT NOT NULL,
  entity_types TEXT[] NOT NULL,          -- which entity types to detect
  custom_terms TEXT[],                   -- always-obfuscate terms
  exclusion_terms TEXT[],                -- never-obfuscate terms
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Audit Log (no raw data, only metadata)
CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  team_id UUID REFERENCES teams(id),
  user_id UUID REFERENCES auth.users(id),
  action TEXT NOT NULL,                  -- 'query', 'config_change', etc.
  provider TEXT,                         -- 'openai', 'anthropic', etc.
  entities_detected INTEGER,
  entities_obfuscated INTEGER,
  model_used TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Agent Registration
CREATE TABLE agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id),
  user_id UUID REFERENCES auth.users(id),
  name TEXT,
  last_seen TIMESTAMPTZ,
  ollama_model TEXT,
  status TEXT DEFAULT 'offline',         -- online, offline
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Provider API Keys (encrypted)
CREATE TABLE provider_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id),
  provider TEXT NOT NULL,
  encrypted_key TEXT NOT NULL,           -- encrypted with user's key
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(team_id, provider)
);
```

**Edge Functions:**

```
/functions/proxy          → AI proxy (receives obfuscated request, forwards to AI provider)
/functions/sync-mappings  → Sync keyword DB between agent and cloud
/functions/audit          → Record audit log entry
/functions/agent-ws       → WebSocket handler for agent connections
```

### 4. LLM Entity Detection Prompts

**General Detection Prompt (sent to local Ollama):**
```
You are a privacy analyst. Identify ALL sensitive or identifying information in the text below.

Categories:
- PERSON: People's names
- ORG: Company or organization names
- PRODUCT: Product or service names
- PROJECT: Internal project codenames
- COMPETITOR: Competitor names or products
- INTERNAL_TERM: Internal jargon or acronyms unique to a company
- FINANCIAL: Specific monetary amounts, contract values, pricing
- GEOGRAPHY: Specific locations, office addresses, regions
- EMAIL: Email addresses
- PHONE: Phone numbers
- URL: URLs or domain names

Already detected (skip these): {known_entities_list}

TEXT:
---
{input_text}
---

Respond ONLY with a JSON array:
[{"text": "exact text", "type": "CATEGORY", "confidence": 0.0-1.0}]
If nothing found, respond: []
```

**For structured data (JSON/CSV inputs):**
- Flatten the structure to text, preserving field names as context
- After detection, map detected entities back to their positions in the structure

### 5. All-Modality Support

**Text Chat/Completion**: Obfuscate all user messages, de-obfuscate assistant responses.

**Structured Output (Slides, Docs)**:
- AI returns structured format (e.g., JSON with slide content, Markdown doc)
- Agent parses the structure, walks all string values, replaces tokens
- Works because tokens like `[ORG_001]` survive through any text-based format

**Code Generation**:
- Obfuscate variable names, comments, string literals that contain sensitive data
- Code structure (syntax, logic) passes through unchanged
- De-obfuscate the generated code's comments, strings, variable names

**Image Descriptions / Alt Text**:
- Obfuscate text prompts for image generation
- De-obfuscate descriptions in responses
- Note: Cannot obfuscate actual image content — flag this limitation

**Embeddings**:
- Obfuscate text before embedding
- Embeddings are mathematical representations — they're safe once the input text is obfuscated

## Project Structure (New Repo)

```
privacy-proxy/
├── packages/
│   ├── core/                      # Shared obfuscation engine
│   │   ├── src/
│   │   │   ├── engine.ts          # Main ObfuscationEngine class
│   │   │   ├── heuristic.ts       # Regex/pattern-based detection
│   │   │   ├── types.ts           # Entity types, interfaces
│   │   │   ├── tokenizer.ts       # Token assignment & management
│   │   │   └── deobfuscate.ts     # Hydration / de-obfuscation
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── agent/                     # Local agent (Node.js service)
│   │   ├── src/
│   │   │   ├── server.ts          # Express/Fastify HTTP server
│   │   │   ├── ollama-client.ts   # Ollama HTTP client
│   │   │   ├── llm-detector.ts    # LLM-based entity detection
│   │   │   ├── sqlite-store.ts    # Local SQLite keyword DB
│   │   │   ├── providers/
│   │   │   │   ├── openai.ts      # OpenAI adapter
│   │   │   │   ├── anthropic.ts   # Anthropic adapter
│   │   │   │   ├── gemini.ts      # Google Gemini adapter
│   │   │   │   └── base.ts        # Base provider adapter
│   │   │   ├── websocket.ts       # Cloud connection (optional)
│   │   │   ├── proxy.ts           # Request interception & routing
│   │   │   └── config.ts          # Agent configuration
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── web/                       # SaaS web app (Next.js)
│       ├── src/
│       │   ├── app/               # Next.js app router
│       │   │   ├── page.tsx       # Landing
│       │   │   ├── dashboard/
│       │   │   ├── settings/
│       │   │   ├── team/
│       │   │   ├── mappings/
│       │   │   ├── audit/
│       │   │   ├── policies/
│       │   │   └── agent/
│       │   ├── components/
│       │   ├── lib/
│       │   │   ├── supabase.ts
│       │   │   └── api.ts
│       │   └── stores/
│       ├── supabase/
│       │   ├── migrations/
│       │   └── functions/
│       │       ├── proxy/
│       │       ├── sync-mappings/
│       │       ├── audit/
│       │       └── agent-ws/
│       ├── package.json
│       └── tsconfig.json
│
├── package.json                   # Monorepo root (pnpm workspaces)
├── pnpm-workspace.yaml
├── turbo.json                     # Turborepo config
└── README.md
```

## Implementation Phases

### Phase 1: Core Engine + Local Agent (MVP)
- `packages/core` — Obfuscation engine with heuristic detection
- `packages/agent` — Local server with OpenAI-compatible proxy
- Ollama integration for LLM detection
- SQLite local keyword DB
- Support for OpenAI as first provider
- **Deliverable**: `npm install -g` → run agent → point app to localhost → obfuscated AI calls work

### Phase 2: Multi-Provider + Structured Output
- Add Anthropic and Gemini provider adapters
- Structured output de-obfuscation (JSON, Markdown, slides)
- Code generation obfuscation/de-obfuscation
- Improved LLM detection prompts based on real-world testing

### Phase 3: SaaS Web App
- Next.js web app with Supabase Auth
- Dashboard, settings, agent download page
- Supabase Edge Functions for cloud proxy
- Audit logging

### Phase 4: Team Features
- Shared keyword DB (Supabase)
- Agent ↔ cloud sync via WebSocket
- Team management, roles
- Obfuscation policies (configurable per-team)

### Phase 5: Enterprise
- SSO/SAML auth
- Admin dashboard with org-wide audit
- On-prem deployment option (Docker)
- Custom entity type definitions
- API key management with rotation
- Compliance reporting

## Project Location

New repo at: `~/privacy-proxy`

## What to Build Now

This plan starts with **Phase 1**: the core obfuscation engine and local agent. This is the foundation everything else builds on.

**Files to create** (in `~/privacy-proxy`):
1. `packages/core/src/types.ts` — Entity types, interfaces
2. `packages/core/src/heuristic.ts` — Regex/pattern-based entity detection
3. `packages/core/src/tokenizer.ts` — Token assignment ([TYPE_NNN])
4. `packages/core/src/engine.ts` — Main ObfuscationEngine orchestrator
5. `packages/core/src/deobfuscate.ts` — Hydration/de-obfuscation
6. `packages/agent/src/ollama-client.ts` — Ollama HTTP client
7. `packages/agent/src/llm-detector.ts` — LLM entity detection with prompts
8. `packages/agent/src/sqlite-store.ts` — Local SQLite keyword DB
9. `packages/agent/src/providers/base.ts` — Base provider adapter interface
10. `packages/agent/src/providers/openai.ts` — OpenAI adapter
11. `packages/agent/src/proxy.ts` — Request interception, obfuscation, forwarding
12. `packages/agent/src/server.ts` — HTTP server setup
13. `packages/agent/src/config.ts` — Agent configuration
14. Monorepo setup: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, tsconfigs

## Verification

1. **Unit tests**: Test heuristic detection, LLM detection (mocked), tokenization, de-obfuscation, provider adapters
2. **Integration test**: Start agent → send OpenAI chat request to localhost → verify request to OpenAI has obfuscated text → verify response to client has de-obfuscated text
3. **Manual test**: Install Ollama with llama3.2 → start agent → use any OpenAI-compatible app pointing to localhost → verify real names/companies never appear in outbound requests
