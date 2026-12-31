# Contributing to SpotMySport

Thanks for helping make SpotMySport better! Bug reports, docs fixes, data-quality improvements and features are all welcome.

## Good first steps

1. Check existing [issues](https://github.com/AnthonY-Dole/SpotMySport/issues) and open one if needed.
2. Fork the repository (or create a branch if you have write access).
3. Keep pull requests focused on one change.

## Local setup

**Prerequisites:** Docker, [uv](https://docs.astral.sh/uv/) (Python 3.13+), Node.js 20+ and npm.

```bash
cp .env.example backend/.env
docker compose up -d db

cd backend
uv sync
uv run alembic upgrade head
uv run python -m app.ingestion.cli run all   # full import is needed for populated data

uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

In another terminal:

```bash
cd mobile
npm install
echo "EXPO_PUBLIC_API_URL=http://<YOUR-LAN-IP>:8000" > .env
npm start
```

The database container exposes PostGIS on `localhost:5433` and creates `spotmysport_test` for integration tests.

## Before opening a PR

Run the checks relevant to your change:

```bash
# Backend
cd backend
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy app

# Mobile
cd mobile
npm test
npm run typecheck
npm run lint
```

All checks also run in GitHub Actions on `main` and pull requests. A PR should be green before review.

## Coding conventions

- **Backend:** Python 3.13, ruff formatting/lint, mypy strict. Keep route schemas in `app/schemas`, business logic in `app/services` or `app/domain`, and SQL in the service layer.
- **Database:** there is one baseline migration (`0001_initial_schema`). Once a database is deployed, add a new Alembic revision instead of editing the baseline. Include constraints, indexes and matching model updates in the same PR.
- **Ingestion:** changes to normalization, sports mapping or deduplication need unit tests and, for end-to-end behaviour, an integration test. Keep Data ES as the canonical source.
- **Mobile:** TypeScript strict, functional components, TanStack Query for API calls. Use theme tokens from `src/theme/tokens.ts` instead of hardcoded colours. Add Jest tests for non-trivial logic and UI behaviour.
- **Map:** edit `src/features/map/map-template.html`; the generated `map-html.generated.ts` is rebuilt automatically by `npm install`, `npm test` and `npm run typecheck`. Do not commit it.
- **Secrets and caches:** never commit `.env` files, tokens, `backend/var/`, `node_modules/` or build artifacts.

## Commit style

Use short, conventional commit messages:

```text
feat(mobile): add sport filter chips
fix(backend): reject unknown contribution place_id
docs: clarify Neon deployment steps
ci: run mobile checks on pull requests
```

## Pull request checklist

- [ ] The change is focused and tested (or has a clear reason not to be).
- [ ] Backend and/or mobile checks pass locally.
- [ ] New API/schema changes are reflected in README or OpenAPI docs.
- [ ] UI changes include a screenshot or short clip when possible.
- [ ] No secrets, local caches or generated files are committed.

## Reporting a bug

Open an issue with the **Bug report** template. Include what you expected, what happened, steps to reproduce, and your platform (OS, browser/phone, Expo Go version or app build) when relevant.

## Data questions

Data comes from Data ES (Licence Ouverte / Etalab 2.0) and OpenStreetMap (ODbL 1.0). Attributions are shown in the app; check the licence section of the README before redistributing derived data.
