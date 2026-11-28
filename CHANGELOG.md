# Changelog

## 0.1.0 — 2026-11-28 (session 1)
### Added
- Requirements analysis with unique IDs, traceability matrix, architecture, DB design, API contract, generated role matrix, UI design system, roadmap, acceptance tests, assumptions/decisions (D-01…D-20), known limitations.
- `packages/shared`: time-zone utilities and time engine (UTC/DST/overnight/breaks), assignment/timesheet/truck/work-order/document state machines, offline sync reconciliation, BigInt decimal money, FX conversion, billing totals, RBAC with object-level checks, dispatch conflicts and recommendations, weekly timesheet builder, export row model and CSV/TSV with formula guarding, duplicate keys, bilingual rule-based SMS extraction, local-LLM guard rails, fr-CA/en-CA catalogues. 59 tests.
- `services/ocr`: Flask OCR service (OpenCV preprocessing, Tesseract fra+eng, FMJ ticket template zones, checkbox and signature detection, receipt parser, dHash), benchmark against the supplied ticket. 11 tests.
- `apps/api/prisma/schema.prisma` (68 tables), docker-compose, nginx, `.env.example`, local-AI benchmark harness.
