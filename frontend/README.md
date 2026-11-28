# Veloce Fleet — Frontend

Standalone React 19 + Vite + Tailwind 4 + PWA frontend for Veloce Fleet (dispatch board, office verification, fleet/garage, management reports, and mobile driver PWA).

Nothing in `frontend/` imports from `../backend/`. Browser-safe domain helpers and `fr-CA`/`en-CA` locales are synced into `src/shared/` and `src/locales/` from the authoritative backend source.

> **Status:** project scaffold, synced shared helpers, and locale catalogues are in place. The React/Vite application is not built yet (see `../IMPLEMENTATION_STATUS.md`).

## Folder layout

```
frontend/
├── src/
│   ├── shared/           GENERATED browser-safe copies of 8 backend domain modules
│   ├── locales/          GENERATED copies of fr-CA.json and en-CA.json
│   ├── app/              app entry, router, providers (planned)
│   ├── layouts/          office & driver shell layouts (planned)
│   ├── pages/            route-level pages (planned)
│   ├── features/         domain UI features (dispatch, SMS, driver, garage, ...) (planned)
│   ├── components/ui/    reusable design-system primitives (planned)
│   ├── hooks/            custom React hooks (planned)
│   ├── services/api/     REST + Socket.IO client layer (planned)
│   ├── stores/           Zustand client state stores (planned)
│   ├── offline/          Dexie IndexedDB offline queue (planned)
│   ├── utils/            frontend-only utilities (planned)
│   └── types/            API DTO & UI types (planned)
├── public/               static PWA assets & icons (planned)
├── tests/
│   ├── unit/             unit tests (locale key-parity test)
│   └── e2e/              Playwright acceptance tests AT-01..AT-11 (planned)
├── package.json
├── tsconfig.json
├── .env.example
└── Dockerfile            multi-stage Vite build served by Nginx (not yet buildable)
```

## Synced files (`src/shared/` & `src/locales/`)

Do not edit files in `src/shared/` or `src/locales/` directly. Edit the authoritative source in `../backend/src/domain/` or `../backend/src/i18n/`, then run:

```bash
cd ../backend && npm run sync:frontend
```

`cd ../backend && npm run check:sync` verifies that no copy has drifted.

## Commands

Run from `frontend/`:

| Command | Description |
|---|---|
| `npm run typecheck` | Strict TypeScript check (`tsc -p tsconfig.json`) |
| `npm test` | Run unit tests (`node --test tests/unit/*.test.ts`) |
| `npm run dev` | Start Vite dev server (once packages & app source exist) |
| `npm run build` | Type-check and build production bundle (`tsc -b && vite build`) |
| `npm run test:e2e` | Run Playwright E2E suite (once implemented) |

## Environment variables

Copy `.env.example` to `.env` (never commit `.env`). Vite only exposes `VITE_*` variables to the browser:

- `VITE_API_URL` — Base URL of the backend API (default `http://localhost:5000`)
- `VITE_DEFAULT_LANGUAGE` — Default UI locale (`fr-CA`)
- `VITE_MAP_TILE_URL` — Map tile server URL (configure a provider for production; see `../docs/assumptions-and-decisions.md` D-10)
