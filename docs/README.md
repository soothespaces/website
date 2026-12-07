# Project Documentation

This directory is the single source of truth for everything about the project — from
high-level product thinking to technical implementation details. If it's worth knowing
about the project, it belongs in here as a markdown file, not in chat history or slides.

## Product

What we're building, for whom, and why.

- [Overview](product/overview.md) — problem statement, the idea, target audience
- [Features](product/features.md) — UI/UX feature specs
- [MVP Scope](product/mvp-scope.md) — MVP for the lo-fi prototype + prioritized reach goals, by work package
- [Work Breakdown](product/work-breakdown.md) — work packages (end-to-end slices), their leads, and the contracts between them
- [Roadmap](product/roadmap.md) — phases, course deadlines, milestones

## Technical

How it's built.

- [Architecture](technical/architecture.md) — system design, frontend/backend/data flow, the installable app and its offline caching
- [Data Sources](technical/data-sources.md) — what data we actually have, and gaps
- [Data Model](technical/data-model.md) — schema for spaces, amenities, ratings, tags
- [Supabase Backend Plan](technical/supabase-backend.md) — schemas, tables, RLS, auth gate, Storage, seed pipeline and migration owners for the MVP
- [Integrations](technical/integrations.md) — GeoJSON/MPrint ingestion, Waitz occupancy API
- [MPrint Room Extraction](technical/mprint-extraction.md) — prototype findings for auto-extracting room polygons from floor plans
- [Accessibility](technical/accessibility.md) — WCAG approach and testing checklist
- [Design System](technical/design-system.md) — color tokens, display modes, component rules

## Decisions

An [Architecture Decision Record](https://adr.github.io/) (ADR) log — one short, dated
file per significant technical decision, kept even after the decision is superseded.

- [0001 — Record architecture decisions](decisions/0001-record-architecture-decisions.md)
- [0002 — Next.js, TypeScript, Tailwind, Vercel](decisions/0002-nextjs-typescript-tailwind-vercel.md)
- [0003 — Supabase as the only backend](decisions/0003-supabase-as-backend.md)
- [0004 — Do not depend on mguide.app's Waitz proxy](decisions/0004-do-not-depend-on-mguide-waitz-proxy.md)
- [0005 — Manual alignment tool for georeferencing MPrint floor plans](decisions/0005-manual-floor-plan-alignment-tool.md)
- [0006 — MapLibre GL + react-map-gl + OpenStreetMap](decisions/0006-maplibre-react-map-gl-osm.md)
- [0007 — Anonymous check-ins, public aggregates only](decisions/0007-anonymous-check-ins-public-aggregates.md)
- [0008 — Room availability from LibCal: read-only, cached, deep-link to book](decisions/0008-libcal-availability-read-only.md)
- [0009 — Radix primitives for interactive UI](decisions/0009-radix-primitives.md)
- [0010 — One button and one icon set](decisions/0010-buttons-and-icons.md)
- [0011 — Signed-in users can see their own check-in history](decisions/0011-own-check-in-history.md) (amends 0007)

## Conventions

- New feature or product idea → add or extend a file under `product/`.
- New technical subsystem or design → add or extend a file under `technical/`.
- A decision that would be annoying to re-litigate later (framework, data store, API
  choice, naming convention) → add a new numbered ADR under `decisions/`. Never edit an
  old ADR's decision after the fact — add a new one that supersedes it and link back.
- Keep this README's tables of contents up to date when adding or removing files.
