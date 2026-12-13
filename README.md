# CommitGuard

> **Automation, but with human factor.**

CommitGuard is a zero-slop, commitment-safe business reply assistant and Gmail workbench. It lets a business store its own profile, products/services catalog, commercial rules, and project deadlines, uses Gemini (`gemini-4-hydrogen`) to scan incoming client messages and prepare accurate draft replies, enforces hard policy guardrails before anything leaves your account, and keeps final human sign-off mandatory.

---

## Key Features

- **Clean Slate on Sign-In**: New Google accounts start empty—no pre-seeded mock rules, fake products, or demo projects cluttering the workspace.
- **About Your Business (AI Context)**: Define your company name, tagline, story/FAQ, core services, working hours, contact info, and preferred tone under **Business & Rules**. AI uses these facts directly in every drafted reply and policy audit.
- **Products & Services Catalog**: Maintain SKUs, pricing, availability (`in_stock`, `pre_order`, `custom_quote`, `unavailable`), categories, and descriptions so AI quotes exact prices and terms.
- **Guardrail Rules & Rates**: Add rate-card, refund, SLA, and scope policies stored per user in Firebase Firestore.
- **Flexible Projects Tracker (`Pending` / `Working` / `Done`)**:
  - Create, edit, filter, search, delete, and flag projects **Done** (or reopen).
  - **Post-Reply Email-to-Project Prompt**: After confirming a client reply, CommitGuard asks whether to add the task into **Projects** and lets you assign `Pending`, `Working`, or `Done` with pre-filled client/title/due-date details.
- **Gmail Inbox + Persistent Permission**:
  - Connects Gmail via Firebase Google OAuth (`gmail.readonly`, `gmail.compose`, `gmail.send`), persists session tokens in `sessionStorage` across reloads (~50 min TTL), and remembers linked status so returning users are not unnecessarily re-prompted for consent.
  - **AI Scan & Draft All**: Batch-scans incoming inbox threads into cached AI drafts for your review—never auto-sends without human sign-off.
- **Human-in-the-Loop Guardrail Pipeline**:
  1. **PII Scrubber** (`src/server/scrubber.ts`) masks emails, phone numbers, tax IDs, API keys, and invoice IDs locally before calling Gemini and rehydrates them afterward.
  2. **AI Grounded Drafting** (`src/server/guardrailPipeline.ts`) drafts structured JSON replies using `gemini-4-hydrogen` grounded in your Business Profile, Rules, Products, and Projects.
  3. **Deterministic Slop Gate** (`src/server/slopGate.ts`) strips hollow openers/filler phrases and enforces conciseness, readability, and commitment token extraction.
  4. **Contradiction Judge & Promise Check** verifies drafts against your rules and locks sending/copying until a human explicitly confirms commitments and/or signs off.
- **Full Localization (`EN` / `RU` / `UZ`)**: Complete English, Russian, and Uzbek support across UI components, Gmail triage reasons, backend API fallbacks, and Gemini system instructions.

---

## Local Setup & Environment Variables

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` (never commit `.env`):

```bash
cp .env.example .env
```

Set your Gemini API key in `.env`:

```env
GEMINI_API_KEY=your_server_side_gemini_api_key
```

> **Security Note**: `GEMINI_API_KEY` is used **only server-side** inside `src/server/guardrailPipeline.ts`. Never expose it with a `VITE_` prefix or in client code.

### 3. Run & Verify

```bash
# Start full-stack Express + Vite dev server on port 3000
npm run dev

# TypeScript check
npm run lint

# Production frontend bundle (outputs to dist/)
npm run build

# Firestore security rules lint
npx eslint firestore.rules

# Start production server (serves dist/ + /api/*)
NODE_ENV=production npm start
```

---

## Pushing to GitHub (Including Safe Force Push)

Before pushing to GitHub, verify no secrets or build artifacts are staged:

1. **Check `.gitignore`** confirms `.env*`, `node_modules/`, `dist/`, `build/`, and `*.log` are ignored (`.env.example` is intentionally tracked without secrets).
2. **Inspect pending files**:

```bash
git status
```

Make sure `.env` does **not** appear in `git status`. If you ever tracked `.env` previously, untrack it with `git rm --cached .env`.

3. **Initialize / Commit changes**:

```bash
git add .
git commit -m "Update CommitGuard: business profile, Uzbek i18n, AI inbox scan, project workflow"
```

4. **Push to GitHub**:

Standard push:

```bash
git remote add origin https://github.com/muxammadali-Bakhtiyorov/Commitguard.git
git branch -M main
git push -u origin main
```

If updating an existing branch with rewritten history, prefer `--force-with-lease` (safer than raw `--force` because it prevents overwriting upstream commits you haven't fetched):

```bash
git fetch origin
git push --force-with-lease origin main
```

---

## Architecture & Context for AIs / Contributors

This section summarizes the codebase structure, runtime contracts, and invariants so AI coding assistants or new engineers can work safely without breaking security or product guarantees.

### Project Map

```text
├── api/index.ts                    # Vercel serverless Express entry point
├── server.ts                       # Local/Node Express server + Vite middleware (port 3000)
├── firebase-applet-config.json     # Client Firebase configuration (projectId: commitguard-517510)
├── firebase-blueprint.json         # Authoritative Firestore entity schemas
├── firestore.rules                 # Hardened owner-scoped Firestore rules (default-deny)
├── src/
│   ├── App.tsx                     # Root auth/workspace bootstrap, tab routing, legal pages
│   ├── shared/types.ts             # Shared TypeScript interfaces across client & server
│   ├── lib/
│   │   ├── firebase.ts             # Firebase Auth, Google Sign-In, Gmail OAuth & sessionStorage cache
│   │   ├── firestoreStore.ts       # Typed Firestore CRUD + permission-denied local fallback for newer collections
│   │   ├── gmailClient.ts          # Browser Gmail REST API wrapper (priority scoring, drafts, send)
│   │   └── i18n.tsx                # EN / RU / UZ language provider & `tr(lang, ...)` helper
│   ├── components/
│   │   ├── TopBar.tsx              # Header navigation + LanguageToggle
│   │   ├── LandingPage.tsx         # Marketing hero, interactive rule demo, EN/RU/UZ landing copy
│   │   ├── WorkbenchView.tsx       # Gmail inbox triage, AI Scan & Draft All, sign-off gate, post-reply project prompt
│   │   ├── ProductsView.tsx        # Products & Services catalog CRUD
│   │   ├── ProjectsView.tsx        # Projects tracker (Pending / Working / Done + Flag Done + delete)
│   │   ├── PoliciesView.tsx        # About Your Business profile + Guardrail Rules CRUD
│   │   ├── LegalPages.tsx          # /privacy and /terms pages
│   │   ├── GoogleSignInButton.tsx  # Google sign-in button component
│   │   └── ErrorBoundary.tsx       # Top-level error boundary with Firestore JSON error formatting
│   └── server/
│       ├── app.ts                  # Express routes (/api/health, /api/bootstrap, /api/v1/*)
│       ├── guardrailPipeline.ts    # Gemini (`gemini-4-hydrogen`) drafting + Contradiction Judge
│       ├── scrubber.ts             # Deterministic PII tokenizer & rehydrator
│       ├── slopGate.ts             # Deterministic AI filler stripper & Flesch-Kincaid checker
│       └── store.ts                # Grounding helpers + localized demo scenario/sample data
```

### API Endpoints (`src/server/app.ts`)

| Method & Path | Purpose | Key Payload / Response |
| --- | --- | --- |
| `GET /api/health` | Service health check | `{ status: "ok", service: "commitguard" }` |
| `GET /api/bootstrap?lang=en\|ru\|uz` | Fetches golden scenarios & reference examples | `{ policies, tasks, products, goldVoiceSamples, goldenScenarios, auditLogs }` |
| `POST /api/v1/draft` | Runs full PII scrub → Gemini draft → Slop Gate → Judge audit | Accepts `channel`, `mode`, `tone`, `lang`, `threadContext`, `userIntent`, `businessProfile`, `policies`, `tasks`, `products`; returns `DraftResponsePayload` (including `suggested_project`) |
| `POST /api/v1/slop-check` | Runs deterministic slop gate preview on arbitrary text | `{ text }` → `{ cleanedText, metrics }` |
| `POST /api/v1/approve` | Records human/manager sign-off on a generated draft | `{ draft_id, approved_by, manager_signer, edited_reply, override_contradiction }` |
| `POST /api/v1/policies` & `DELETE /api/v1/policies/:id` | Server-memory rule helpers (signed-in users persist to Firestore) | `PolicyDocument` |
| `POST /api/v1/webhooks/pm` | Updates server-memory project status/due date | `{ task_id, approved_due_date, status }` |

### Firestore Schema & Security Model (`firestore.rules` & `firebase-blueprint.json`)

- **Default-deny** catch-all rule (`allow read, write: if false;`), scoped strictly to `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`.
- **Collections**:
  - `users/{userId}` — User profile + `gmailConnected` boolean flag.
  - `users/{userId}/business/{profileId}` — Business profile (`companyName`, `tagline`, `aboutText`, `servicesOverview`, `workingHours`, `contactInfo`, `toneNotes`).
  - `users/{userId}/rules/{ruleId}` — Commercial rules (`rate_card`, `refund`, `sla`, `scope`).
  - `users/{userId}/schedules/{scheduleId}` — Projects (`Pending`, `Working`, `Done`, `approvedDueDate`, `clientName`, `notes`).
  - `users/{userId}/products/{productId}` — Catalog items (`price`, `availability`, `category`, `description`).
  - `users/{userId}/approvals/{approvalId}` — Immutable approved reply ledger (`update: false`, `delete: false`).
- **Important Invariant**: Do not modify `firestore.rules` without also validating via `npx eslint firestore.rules` and deploying rules to the Firebase project (`commitguard-517510`).

### Coding Invariants for AI Maintainers

1. **Human-in-the-Loop Is Non-Negotiable**: Never auto-send Gmail replies or bypass `confirmedCommitments` / contradiction warnings. Batch scanning in `WorkbenchView.tsx` must only populate **drafts** in state.
2. **Empty Ground-Truth Must Stay Empty**: In `src/server/store.ts`, `retrieveRelevantGroundTruth` uses explicit `!== undefined` checks so a logged-in user with `[]` rules/tasks never falls back to demo studio policies.
3. **Server-Side Gemini Calls Only**: Keep `@google/genai` strictly in `src/server/guardrailPipeline.ts` using `process.env.GEMINI_API_KEY` and model `'gemini-4-hydrogen'`.
4. **3-Language Parity**: Every user-visible string should support `en`, `ru`, and `uz` via `tr(lang, { en, ru, uz })` from `src/lib/i18n.tsx`.
