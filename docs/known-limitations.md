# Known Limitations

## Caused by the build environment (2026-11-28 session)
- **No package registry access.** React, Vite, Express, Prisma, BullMQ, ExcelJS, Zod and the rest of the required stack could not be installed. So the REST API (`backend/src/modules`, `server.ts`) and React/Vite app (`frontend/src/app`, `pages`, `features`) are **not implemented**, the dependency versions in `backend/package.json` and `frontend/package.json` are unverified, and **no lockfile exists yet**.
- **No MySQL server or Docker daemon.** `schema.prisma` has passed only a structural lint. `prisma validate`, the migrations and `docker compose config` have not been run.
- **No Ollama.** No local model has been selected or benchmarked. The guard rails are tested with mocked model output only.

## Inherent and technical
- **Handwriting OCR.** Tesseract cannot read the handwritten values on the supplied FMJ ticket photo (4/13 fields correct, all of them layout-based). Manual verification is mandatory, as the requirements state. A handwriting engine and capture-quality rules are pending (D-12).
- **OCR template** `fmj_ticket_v1` was calibrated from a single photo and must be recalibrated with real scans.
- **Background GPS** from a PWA is not reliable on iOS or Android. It needs the Capacitor native layer and physical-device testing (R-GPS-05). Nothing is marked complete before that testing.
- **SMS extraction** is dictionary-driven. Unknown clients, places and cities are left unfilled or flagged rather than guessed, so recall depends on keeping master data and aliases current.
- **Equipment mapping** of "3ESS" to "3 essieux (3-axle)" is provisional (D-02).
- **Exchange rates** are entered and approved manually. No live FX feed is assumed.
- **Not an ELD** and not an hours-of-service compliance system. No regulatory certification is claimed.
