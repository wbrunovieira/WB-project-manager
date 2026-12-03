# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Next.js 15 project management app with issue tracking, time tracking, and SLA monitoring. Stack: TypeScript, Prisma 6 (SQLite), NextAuth v5 (beta), React 19, Tailwind CSS 4, shadcn/ui.

## ⚠️ Sempre rastreie o trabalho como issues (skill `track-work`)

Este projeto se auto-gerencia. **Toda melhoria, correção, feature ou débito
técnico DEVE virar uma issue** no projeto "WB Projects" (`cmor7mjuc000dpa01z8izh57o`),
via a própria API do app, com o status mantido em dia (Backlog/Todo → In Progress
→ Done). Antes de planejar ou iniciar trabalho não-trivial, e sempre que
descobrir um bug/melhoria, invoque a skill **`track-work`** (`.claude/skills/track-work/SKILL.md`)
— ela tem o projectId, os status IDs, a localização da API key e os comandos.

Ao manter a doc da API: qualquer mudança em rotas sob `src/app/api` exige
atualizar `openapi.yaml` e rodar `pnpm openapi:build` (a spec alimenta o Swagger
UI em `/api/docs`); há teste que falha se a spec ficar dessincronizada.

Skills relacionadas (`.claude/skills/`): **`track-work`** (rastrear trabalho como
issues no board) e **`onboard-project-agent`** (gerar a mensagem de onboarding
quando o Bruno mandar o link de um projeto em produção e pedir para ensinar o
Claude daquele projeto a gerenciá-lo via API).

## Development Commands

Package manager: **pnpm** (pinned via `packageManager` in package.json; build scripts approved in `pnpm-workspace.yaml` `allowBuilds`).

```bash
pnpm dev                       # Start development server
pnpm build                     # Build for production
pnpm lint                      # Lint code
pnpm db:seed                   # Seed database with initial data
pnpm exec prisma migrate dev   # Run migrations after schema changes
pnpm exec prisma generate      # Regenerate Prisma client after schema changes
```

## Testing

Tests use **Vitest** with `happy-dom` environment. Test files are in `__tests__/`.

```bash
pnpm test                                          # Run all tests in watch mode
pnpm test -- --run                                 # Run all tests once (no watch)
pnpm test:unit                                     # Run only unit tests
pnpm test __tests__/unit/business-hours.test.ts    # Run a specific test file
pnpm test -- -t "test name pattern"                # Run tests matching a name pattern
pnpm test:coverage                                 # Run with coverage report
pnpm test:ui                                       # Visual test UI in browser
```

```bash
pnpm test:e2e                                      # E2E: real standalone server + real SQLite (no mocks)
```

**Test structure:**
- `__tests__/unit/` — unit tests for `src/lib/` (business-hours, auth/api-auth, validation, reorder)
- `__tests__/unit/api/` — unit tests for every API route (Bearer + session paths, SLA side effects)
- `__tests__/unit/api-architecture.test.ts` — architecture lock: every business route must export its HTTP methods wrapped in `withAuth`; importing `@/lib/auth` in a route fails the suite
- `__tests__/e2e/` — separate config (`vitest.e2e.config.ts`); globalSetup builds the app, runs `prisma migrate deploy` on a temp SQLite db, seeds it, and boots `.next/standalone/server.js` on port 3100

**Test setup** (`vitest.setup.ts`):
- Auto-mocks `@/lib/auth` (NextAuth) and `@/lib/prisma` (Prisma client with all models)
- Sets test environment variables (`DATABASE_URL`, `AUTH_SECRET`, `API_KEY`, etc.)
- Mocks reset automatically between tests via `mockReset`, `restoreMocks`, `clearMocks`
- Cast NextAuth mock: `const mockAuth = auth as unknown as ReturnType<typeof vi.fn>`

## Database Setup

1. Copy `.env.example` to `.env` and configure:
   - `DATABASE_URL` — SQLite database path (default: `file:./dev.db`)
   - `AUTH_SECRET` — Random secret for NextAuth
   - `NEXTAUTH_URL` — Application URL
   - Seed user credentials (`SEED_USER_NAME`, `SEED_USER_EMAIL`, `SEED_USER_PASSWORD`)
   - `ALLOWED_ORIGIN` — For CORS if integrating external apps
   - `API_KEY` / `API_KEY_USER_ID` — For API key authentication
   - `ALLOW_REGISTRATION` — Public sign-up. **Defaults to closed**: only the exact
     string `"true"` opens it. `POST /api/auth/register` answers 403 otherwise, and
     the login page hides the sign-up link. To add someone: flip it on, let them
     register, flip it back. Until the app left Authelia, that gate was the only
     thing keeping the internet off this route.

2. Run Prisma migrations and seed:
```bash
pnpm exec prisma migrate dev
pnpm db:seed
```

## Architecture

### Authentication & Authorization

- **NextAuth v5** (beta) with JWT strategy configured in `src/lib/auth.ts`
- Credentials provider with bcrypt password hashing; session includes user ID
- Middleware (`src/middleware.ts`) protects all routes except `/api/*`, `/_next/*`, favicon; redirects unauthenticated users to `/login`
- API routes use `withAuth` wrapper from `src/lib/api-auth.ts` — supports both API Key (Bearer token) and Session Cookie auth
- API Key validated using SHA-256 hash comparison against `API_KEY` env var
- CORS configured in `withCors` helper for external app integration

### Acesso por projeto (colaboradores)

A regra mora em `src/lib/access.ts` (tabela no topo do arquivo) — não filtre por
`workspaceMember` à mão numa rota ou página de issues/projetos. Membro de
workspace tem acesso amplo; `ProjectMember` alcança só o projeto e, no papel
MEMBER, só as issues que criou ou em que é assignee. Acesso é concedido na tela
do projeto (OWNER/ADMIN do workspace); cada usuário cria a própria API key em
`/settings`. A API key de ambiente não concede acesso. A UI esconde ações via
`usePermissions()`; quem garante é a API. Nunca use `assignee: true` /
`creator: true` num include: devolve o hash da senha.

### Application Structure

**Route Groups:**
- `app/(auth)/` — Public authentication pages (login, register)
- `app/(main)/` — Protected application pages with shared layout
- `app/api/` — API routes for CRUD operations

**Key Protected Routes:**
- `/(main)/dashboard` — Main dashboard
- `/(main)/projects` — Projects list and `[projectId]` detail view
- `/(main)/my-issues` — User's assigned issues
- `/(main)/time-tracking` — Time tracking overview
- `/(main)/maintenance` — Maintenance dashboard
- `/(main)/workspaces` — Workspace management

### Data Model Hierarchy

**Workspace → Projects → Issues**

1. **Workspace**: Top-level org unit with members (roles: OWNER, ADMIN, MEMBER, GUEST), labels, and statuses
2. **Project**: Types (DEVELOPMENT, MAINTENANCE), statuses (PLANNED, IN_PROGRESS, COMPLETED, CANCELED). Contains milestones, features (categorization with colors), and SLA configs
3. **Issue**: Types (FEATURE, MAINTENANCE, BUG, IMPROVEMENT), priorities (URGENT, HIGH, MEDIUM, LOW, NO_PRIORITY). Linked to status, assignee, labels, milestone, feature. Tracks comments, time entries, and SLA metrics

**Ordering**: Issues, milestones, and projects each have an `order` field. Reorder via `POST /api/issues/reorder`, `POST /api/milestones/reorder`, `POST /api/projects/reorder`.

### Time Tracking System

- `TimeTrackerContext` (`src/contexts/time-tracker-context.tsx`) provides global state; hook: `useTimeTracker()`
- Real-time elapsed time updated every 1 second for all active entries
- `FloatingTimer` component shows active timers as UI overlay
- API: `POST /api/time-entries` (start), `PATCH /api/time-entries/[id]` (stop)

### Business Hours & SLA Tracking

**Business Hours** (`src/lib/business-hours.ts`):
- Monday–Friday, 9 AM–6 PM (9 hours/day)
- All SLA calculations use business hours, not calendar time
- Key functions: `calculateBusinessHours`, `checkSLAStatus`, `addBusinessHours`, `isBusinessHours`

**SLA Metrics** (tracked on Issue model):
- `reportedAt` — Editable; defaults to `createdAt`
- `firstResponseAt` — Auto-set when issue moves to IN_PROGRESS
- `resolvedAt` — Auto-set when issue moves to DONE
- `resolutionTimeMinutes` — Business hours from `reportedAt` to `resolvedAt`
- `reopenCount` — Increments each time issue moves from DONE back to non-DONE

**SLA Config** (per project): `firstResponseTimeHours` and `resolutionTimeHours` per issue type/priority combination. Status colors: green (on-time), yellow (at-risk ≥80%), red (overdue ≥100%).

### Prisma Configuration

- Custom output path: `src/generated/prisma` (configured in `prisma/schema.prisma`)
- Import from: `@/generated/prisma`
- `eslint.config.mjs` must ignore `src/generated/**` to avoid linting generated code

### UI Components

- **shadcn/ui** components in `src/components/ui/`
- `@dnd-kit` for drag-and-drop reordering (issues, milestones, projects)
- React Hook Form + Zod for all forms
- Toast component requires `cva` variants for `variant="destructive"` to work

### Layout Hierarchy

```
app/layout.tsx (Root: Toaster, global styles)
└── (main)/layout.tsx (Protected pages)
    └── TimeTrackerProvider
        ├── Sidebar
        ├── Header
        ├── {page content}
        └── FloatingTimer (active timer overlay)
```

## Important Patterns

### API Route Pattern

Every business route MUST export its HTTP methods wrapped in `withAuth` (accepts
API key Bearer AND session cookie; 401s carry CORS headers). Inline session auth
(`await auth()` / importing `@/lib/auth`) in a route fails the architecture test.

```typescript
import { withAuth, withCors } from "@/lib/api-auth";

// Static route
export const GET = withAuth(async (req, userId) => {
  const response = NextResponse.json({ data });
  return withCors(response);
});

// Dynamic route — type the ctx generic; params come from ctx
export const PATCH = withAuth<{ params: Promise<{ id: string }> }>(
  async (req, userId, ctx) => {
    const { id } = await ctx.params;
    // check workspace membership with userId before touching data
    return withCors(NextResponse.json({ id }));
  }
);
```

API key requests act as the user in `API_KEY_USER_ID` (required env — the key is
rejected without it). Public by design: `GET /api/health`, `OPTIONS`, `/api/auth/*`.

### Issue Status Side Effects

When updating issue status via `PATCH /api/issues/[id]`:
- Moving to IN_PROGRESS → set `firstResponseAt` if not already set
- Moving to DONE → set `resolvedAt`, calculate `resolutionTimeMinutes`
- Moving from DONE → increment `reopenCount`, clear `resolvedAt`

### TypeScript / ESLint Gotchas

- Prisma `Date` objects must be serialized (`.toISOString()`) before passing to Client Components — use `Date | string` or `string` in client-facing interfaces
- `any` → `Record<string, unknown>` for dynamic objects
- API response casting: `response.json()` → `as unknown as Type` in callers
- Unused catch params: `catch {` not `catch (error)`
- HTML entities in JSX: `&apos;`, `&ldquo;`, `&rdquo;`
- Empty interfaces → type aliases: `type X = React.HTMLAttributes<...>`
- Most UI components are Client Components (`"use client"`) due to interactive forms and time tracker context

## Path Aliases

Use `@/` prefix for imports from `src/`:
```typescript
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import type { Issue } from "@/generated/prisma";
```

## External Integration

- `scripts/API-KEY-AUTH.md` — API key auth details (endpoints, behavior, config)
- `scripts/BULK-CREATE-API.md` — Bulk issue creation (1–100 issues per request)
- ALL business API routes accept both Bearer token (API key) and session cookie auth
- Never commit API keys or tokens in docs/scripts — use `$API_KEY` from the environment

## Deployment

Production server at `45.90.123.190` (`projects.wbdigitalsolutions.com`), port 3002, deployed via Docker + Ansible.

Preferred: push to `main` → CI green → approve the `production` environment in GitHub Actions (CD runs the same playbook).

```bash
# Manual redeploy (git pull + docker rebuild). Vault password lives OUTSIDE the
# repo, in ~/.ansible/vault-pass-wb-project-manager (chmod 600) — NEVER commit it.
cd deploy/ansible && ansible-playbook playbooks/quick-deploy.yml --vault-password-file ~/.ansible/vault-pass-wb-project-manager -v
```

The Docker build uses pnpm (via corepack, Node 24) for the deps/build stages. The Prisma CLI for runtime migrations comes from a dedicated `prisma-cli` stage that npm-installs `prisma` (flat layout, version read from package.json) into `/app/prisma-cli/node_modules` — kept separate from the standalone build's `node_modules` to avoid symlink collisions. The entrypoint invokes it via `node prisma-cli/node_modules/prisma/build/index.js migrate deploy` (no `npx`/`pnpm` in the runner).
