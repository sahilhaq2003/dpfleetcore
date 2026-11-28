# Veloce Fleet

A bilingual (fr-CA / en-CA) trucking operations platform for a Quebec carrier: dispatch, driver time and GPS, job tickets with OCR, fuel and expenses, weekly timesheets, fleet and garage. It runs entirely on self-hosted, open-source components. There is no Claude/Anthropic or paid AI dependency at runtime.

> **Status:** foundation stage. The domain logic, the SMS extraction engine and the OCR service are implemented and tested. The API and web app are not built yet. See `IMPLEMENTATION_STATUS.md`.

## What runs today
```bash
# Node ≥ 22.18 (runs TypeScript directly), Python 3.12+, Tesseract 5 with fra+eng
npm run check            # typecheck + 59 domain tests + 11 OCR tests
npm run bench:ocr        # writes docs/ocr-benchmark.md
node scripts/gen-role-matrix.ts
```

Try the SMS engine:
```bash
node -e "import('./packages/shared/src/sms/extract.ts').then(m => console.dir(m.extractSms('DARCHE. LUNDI 30 NOVEMBRE 2026 26-076 … À L\'Heure.'), {depth: 4}))"
```

Run the OCR service locally:
```bash
cd services/ocr && pip install -r requirements.txt
OCR_INTERNAL_TOKEN=dev-token python -m veloce_ocr.app      # POST /v1/ocr (internal only)
```

## Target stack
React 19 + Vite + Tailwind 4 + TanStack + i18next + Dexie (PWA) · Node 22 + Express 5 + Prisma + MySQL 8 + Redis/BullMQ + Socket.IO · MinIO · Python OCR service (Tesseract/OpenCV) · Ollama (optional) · Docker Compose + Nginx.

## Setup (once packages can be installed)
```bash
cp .env.example .env               # fill secrets
npm install
docker compose up -d mysql redis minio ocr
npm run db:migrate && npm run db:seed
npm run dev
# optional local AI:  docker compose --profile ai up -d ollama && docker compose exec ollama ollama pull <model chosen per D-11>
```
**Windows:** use WSL2 + Docker Desktop. **macOS:** Docker Desktop, or Colima. **Linux:** Docker Engine + the compose plugin. For Tesseract outside Docker: `apt install tesseract-ocr tesseract-ocr-fra`, `brew install tesseract tesseract-lang`, or the UB-Mannheim installer on Windows.

## Docs
`docs/requirements-analysis.md` · `requirements-traceability.md` · `system-architecture.md` · `database-design.md` · `api-specification.md` · `role-permissions.md` · `ui-design-system.md` · `implementation-roadmap.md` · `acceptance-tests.md` · `assumptions-and-decisions.md` · `known-limitations.md` · `ocr-benchmark.md`

**Not a certified ELD / hours-of-service system.**
