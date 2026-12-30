# Jesse Ng'eno — Authentication, Security & List Management Handoff

## 1. Scope & ATF Requirements Covered

This implementation covers Jesse Ng'eno's deliverables across `feature/authentication` and `feature/list-management`:

1. **Authentication & Backend Security (`feature/authentication`)**
   - Email + password registration (`Signup.tsx`), login (`Login.tsx`), and logout (`Dashboard.tsx` / `AuthContext.tsx`) backed by Supabase Auth (server-side password hashing).
   - Persistent, auto-refreshing sessions across browser reloads via Supabase JS (`persistSession: true`, `autoRefreshToken: true`) plus explicit session expiry checking, refresh fallback, and focus/visibility re-validation.
   - Frontend route guards (`ProtectedRoute`, `PublicOnlyRoute`) redirecting signed-out visitors away from `/dashboard` and `/lists` to `/login`, and preventing signed-in visitors from getting stuck on `/login` or `/signup`.
   - PostgreSQL schema & strict Row-Level Security (`database/001_schema_and_rls.sql`) enforcing `auth.uid() = user_id` on `public.lists` and `public.todos`, revoking `anon` table/RPC privileges, and blocking ownership transfers via database triggers.
   - Clean, user-safe validation and error handling for empty fields, malformed emails, weak passwords, duplicate accounts (including Supabase's obfuscated empty-`identities` response), invalid credentials, rate limits, and expired sessions.

2. **List Management & Database Integration (`feature/list-management`)**
   - Create list with client + database validation (`trim()`, 1–100 characters).
   - Inline list rename (`ListCard.tsx`) with `Enter` to save, `Escape` to cancel, no-op skip if unchanged, and inline validation/API error reporting.
   - Delete list with explicit accessible confirmation modal (`ConfirmDeleteModal.tsx`) showing the list name and open-item impact; database `ON DELETE CASCADE` deletes child `todos` atomically.
   - Scoped reads & open (incomplete) item counts computed in a single database query (`public.get_lists_with_open_counts()`) without N+1 queries (with a single batched PostgREST select fallback if the RPC is not yet created).
   - Full UI coverage for loading skeletons, empty state, inline mutation errors, and fetch error state with a **Retry** action.

---

## 2. Files Created

### Root & Configuration
- `.gitignore` — Excludes `node_modules/`, `.env`, `.env.*` (except `.env.example`), `dist/`, `coverage/`, `.vercel/`, and local editor files.
- `.env.example` & `frontend/.env.example` — Template placeholder variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). **Never place `service_role` keys here.**
- `frontend/vercel.json` — SPA rewrite rule so direct reloads on `/login`, `/signup`, `/dashboard`, and `/lists` resolve cleanly on Vercel.

### Database & RLS (`database/`)
- `database/001_schema_and_rls.sql` — Idempotent SQL migration creating `public.lists`, `public.todos`, indexes, trim/ownership triggers, least-privilege grants, RLS policies, and `public.get_lists_with_open_counts()`.

### Auth & Security (`frontend/src/`)
- `frontend/src/lib/supabase.ts` — Environment validation and singleton Supabase browser client.
- `frontend/src/types/auth.ts` — Auth error codes, result interfaces, and `AuthServiceError`.
- `frontend/src/services/authService.ts` — Input validation, error mapping, signup/login/logout, session expiration check & refresh, `requireAuthenticatedUser()`, and auth event subscription.
- `frontend/src/context/authContextValue.ts` & `frontend/src/context/AuthContext.tsx` — React session provider, cross-event listener, visibility/focus expiry guard, and `syncAuthSession()`.
- `frontend/src/components/ProtectedRoute.tsx` — `ProtectedRoute` and `PublicOnlyRoute` with safe internal redirect validation.
- `frontend/src/pages/Login.tsx` & `frontend/src/pages/Signup.tsx` — Mobile-responsive auth forms with accessible errors and password visibility toggles.

### List Management (`frontend/src/`)
- `frontend/src/types/list.ts` — `TodoList`, `ListErrorCode`, `ListServiceError`, and `MAX_LIST_NAME_LENGTH`.
- `frontend/src/services/listService.ts` — `validateListName()`, `getLists()`, `createList()`, `renameList()`, and `deleteList()` (never accepts client `userId`; always binds `user.id` from `requireAuthenticatedUser()`).
- `frontend/src/components/ListCard.tsx` — Responsive card with open-item count badge, inline rename form, and delete button.
- `frontend/src/components/ConfirmDeleteModal.tsx` — Accessible delete confirmation dialog with `Escape` / backdrop cancel and failure recovery.
- `frontend/src/pages/Dashboard.tsx` — Scoped list workspace with summary metrics, create bar, loading/empty/error states, and logout button.
- `frontend/src/App.tsx` — Route wiring (`/`, `/login`, `/signup`, `/dashboard`, `/lists`, `*`).

### Automated Tests (`frontend/src/**/__tests__/`)
- `frontend/src/services/__tests__/authService.test.ts`
- `frontend/src/components/__tests__/ProtectedRoute.test.tsx`
- `frontend/src/pages/__tests__/AuthPages.test.tsx`
- `frontend/src/services/__tests__/listService.test.ts`
- `frontend/src/pages/__tests__/Dashboard.test.tsx`

---

## 3. Environment Variables

Set these in `frontend/.env.local` for local runs and in **Vercel Project Settings -> Environment Variables** (both Production and Preview):

| Variable | Required | Exposure | Description |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | Client-safe | Supabase Project URL (`https://<ref>.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Yes | Client-safe | Supabase Project `anon` public key |

> **Security Note:** Never define or commit `SUPABASE_SERVICE_ROLE_KEY` in `frontend/` or `.env.example`.

---

## 4. Database Tables, RLS Policies & API Contracts

### Tables (`database/001_schema_and_rls.sql`)

- **`public.lists`**: `id (uuid PK)`, `user_id (uuid FK -> auth.users ON DELETE CASCADE, default auth.uid())`, `name (text, trimmed, 1..100 chars)`, `created_at`, `updated_at`.
- **`public.todos`**: `id (uuid PK)`, `list_id (uuid FK -> public.lists ON DELETE CASCADE)`, `user_id (uuid FK -> auth.users ON DELETE CASCADE, default auth.uid())`, `title (text, trimmed, 1..250 chars)`, `is_completed (boolean default false)`, `created_at`, `updated_at`.

### RLS & Grants

- `REVOKE ALL ON TABLE public.lists, public.todos FROM anon, PUBLIC;`
- `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.lists, public.todos TO authenticated;`
- `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` on both tables.
- Separate `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies on `lists` enforce `auth.uid() IS NOT NULL AND auth.uid() = user_id`.
- Separate policies on `todos` additionally verify parent `list_id` ownership (`EXISTS (SELECT 1 FROM public.lists l WHERE l.id = list_id AND l.user_id = auth.uid())`).
- Before-write triggers (`handle_list_write`, `handle_todo_write`) trim text inputs and raise SQLSTATE `42501` if an update attempts to change `user_id`.

### Application Routes & Service Interface

| Route / Operation | Guard / Enforcement | Request / Input | Response / Output | Error Codes |
| --- | --- | --- | --- | --- |
| `/login`, `/signup` | `PublicOnlyRoute` (redirects authed users to `/dashboard`) | `{ email, password, confirmPassword? }` | `AuthResult` (`user`, `session`, `requiresEmailConfirmation`) | `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `403 EMAIL_NOT_CONFIRMED`, `409 DUPLICATE_ACCOUNT`, `429 RATE_LIMITED` |
| `/dashboard`, `/lists` | `ProtectedRoute` (redirects signed-out users to `/login`) | Authenticated session | Scoped list workspace | Redirects to `/login` when unauthenticated/expired |
| `getLists()` | `requireAuthenticatedUser()` + `SECURITY INVOKER` RPC `get_lists_with_open_counts()` | None (uses `auth.uid()`) | `TodoList[]` with `openItemCount` | `401 UNAUTHORIZED`, `403 FORBIDDEN`, `503 NETWORK_ERROR` |
| `createList(name)` | `requireAuthenticatedUser()` + `lists_insert_own` RLS | `name` (trimmed, 1–100 chars) | Created `TodoList` (`openItemCount: 0`) | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN` |
| `renameList(listId, name)` | `requireAuthenticatedUser()` + `.eq('user_id', user.id)` + `lists_update_own` RLS | `listId`, `name` (trimmed, 1–100 chars) | Updated `TodoList` | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND` |
| `deleteList(listId)` | `requireAuthenticatedUser()` + `.eq('user_id', user.id)` + `lists_delete_own` RLS | `listId` | `void` (cascades child `todos`) | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND` |

---

## 5. Local Setup & Verification Commands

```bash
# 1. Configure frontend environment (after creating a Supabase project)
cp .env.example frontend/.env.local
# Edit frontend/.env.local with your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY

# 2. Apply database/001_schema_and_rls.sql in the Supabase SQL Editor

# 3. Install & verify locally
cd frontend
npm install
npm run typecheck
npm run lint
npm run test
npm run build
npm run dev
```

---

## 6. Phase 4 Handoff Notes for Admin & Teammates

- **Vercel Deployment Settings:** Set Vercel **Root Directory** to `frontend`, Framework Preset to `Vite`, and configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for both **Production** and **Preview**.
- **Instant Judge Signup in Supabase:** Under **Supabase Dashboard -> Authentication -> Providers -> Email**, if you want judges to sign up and land on `/dashboard` immediately without clicking an email link, disable **Confirm email**. (If left enabled, `Signup.tsx` displays a clear confirmation screen.)
- **Live Vercel Smoke Test Checklist (to run after merging & setting Vercel env vars):**
  1. Visit deployed `/dashboard` while signed out -> verify redirect to `/login`.
  2. Sign up with a new email/password -> verify redirect to `/dashboard`.
  3. Reload the browser tab (`F5`) -> verify session persists on `/dashboard`.
  4. Create a list, rename it inline, reload to confirm DB persistence, then delete via the confirmation modal.
  5. Test cross-user isolation with a second account -> verify User B cannot see or modify User A's lists.
  6. Sign out -> verify redirect to `/login` and `/dashboard` access is blocked again.
- **Teammate Integration (`todos`):** The `public.todos` table and RLS policies are included in `database/001_schema_and_rls.sql` so whoever implements task items can query/mutate `todos` scoped by `list_id` and `user_id = auth.uid()`; `openItemCount` on the dashboard updates automatically from `is_completed = false`.
