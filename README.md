A sensory-focused campus mapping application for finding study spaces based on
environmental conditions (noise, lighting, accessibility) and real-time occupancy.

See [docs/](docs/README.md) for the full project documentation — product overview,
features, technical architecture, and decision log.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

This repo uses npm (there's a `package-lock.json`), so use `npm`, not yarn.

### 1. Install

```bash
npm install
```

### 2. Pull env vars from Vercel

The app talks to the production Supabase project, and its settings live in the
Vercel project (`soothespaces`, team `tanner-s-projects`). You need to be a member
of that Vercel team. One-time setup:

```bash
npx vercel login
npx vercel link        # pick tanner-s-projects / soothespaces
```

Then, any time the env vars change:

```bash
npm run env:pull       # = vercel env pull .env.local --environment=production
```

This writes `.env.local` (git-ignored). The Supabase vars are only set for the
Production environment in Vercel, which is why the script passes
`--environment=production`. Vars marked Sensitive in Vercel (service role key,
DB password) come down empty; the app doesn't need them. The ones it reads are
listed in [`.env.example`](.env.example):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the newer name for the anon key; safe in
  the browser because Row Level Security decides what it can read and write)
- `NEXT_PUBLIC_MAPTILER_KEY` (map tiles; restrict it to our domains in the MapTiler
  dashboard). Optional: without it the map falls back to OpenFreeMap's keyless
  OSM styles, which look different but work the same.

### 3. Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Supabase

- **Clients:** `src/lib/supabase/client.ts` (Client Components) and
  `src/lib/supabase/server.ts` (Server Components, Server Functions, Route
  Handlers). `src/proxy.ts` refreshes the auth session cookie on each request
  (Next 16 renamed `middleware.ts` to `proxy.ts`).
- **Schema changes** are migration files in `supabase/migrations/`, shipped in a PR:
  1. Create one with `npx supabase migration new <name>` and write the SQL.
  2. Open a PR. The **Supabase migrations** workflow applies every migration to a
     throwaway Postgres and lints the result, so broken SQL fails the PR.
  3. Merge to `main`. The Supabase GitHub integration ("Deploy to production") applies
     the new migrations to the production database.

  Don't apply schema changes straight to production (dashboard SQL editor or the MCP
  server's `apply_migration`): the deploy would then try to re-run them, and the repo
  stops being the record of the schema ([ADR 0003](docs/decisions/0003-supabase-as-backend.md)).
  The MCP server is still the way to read the schema, run queries, and check logs.
- **Types:** `src/types/supabase.ts` is generated. Regenerate after a schema change
  with `npm run db:types` (needs `npx supabase login` once), or with the MCP
  server's `generate_typescript_types`.
- **Local stack (optional):** `supabase/config.toml` is there so `npx supabase start`
  can run a local Postgres in Docker, but day-to-day development uses the
  production project.

## Sign-in

Google only, `@umich.edu` only ([ADR 0003](docs/decisions/0003-supabase-as-backend.md)).

- **Flow:** `/login` posts to `/auth/login`, which sends the user to Google via
  Supabase. Google returns to `/auth/callback` on the same origin (localhost, a
  preview URL or production), which sets the session cookie and redirects to `next`.
  Sign out by posting to `/auth/signout`.
- **In components:** `useSession()` from `src/lib/auth/use-session.ts` gives
  `{ user, loading }`. Show `<SignInPrompt reason="to check in" />` to guests in
  place of a signed-in-only action; it brings them back to the same page. Anything
  that must be trusted is checked on the server (`supabase.auth.getClaims()`) and by
  RLS, never only by the hook.
- **`@umich.edu`:** enforced by the `before_user_created` auth hook (must be enabled
  in the dashboard under Authentication → Hooks) and again in `/auth/callback`.
- **Redirect URLs:** a deployment can only sign in if its origin is allowed in
  Supabase → Authentication → URL Configuration:
  - Site URL: `https://soothespaces.vercel.app`
  - Redirect URLs: `https://soothespaces.vercel.app/**`, `http://localhost:3000/**`,
    `https://*-tanner-s-projects.vercel.app/**`

  If the callback URL isn't allowed, Supabase silently sends the user to the Site
  URL instead. Never use a `*-tanner-s-projects.vercel.app` alias as the Site URL:
  those sit behind Vercel's team login, so anyone outside the team gets stuck there.

## CI and smoke tests

The **CI** workflow (`.github/workflows/ci.yml`) runs on every pull request and every
push to `main`, and cancels a run when a newer push supersedes it. On Node 22 it runs:

```bash
npm ci
npm run lint
npm run typecheck   # next typegen && tsc --noEmit
npm test            # unit tests (tsx --test)
npm run build
npm run smoke       # starts `next start` on the build and checks the key pages
```

Run the same list locally before you push. CI builds with placeholder
`NEXT_PUBLIC_SUPABASE_*` values, never the real ones (the build inlines them into the
browser bundle). Nothing in the build or the smoke test needs Supabase, so they pass
with or without `.env.local`.

`npm run smoke` (`scripts/smoke/smoke.test.mjs`, plain `node:test` and `fetch`) checks
that `/`, `/map`, `/login`, `/help`, `/privacy`, `/terms` and `/settings` answer 200 with
their own title and heading, that `/map` has the map container, and that an unknown
path is a 404. With no `BASE_URL` it starts `next start` on the last `npm run build`
itself. Point it at a deployment to check that instead; it only reads pages:

```bash
BASE_URL=https://soothespaces.vercel.app npm run smoke
```

A Vercel preview behind Deployment Protection answers 401 to the smoke test; check
production, or a preview you've made public.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
