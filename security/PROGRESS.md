# Security audit — progress

## Done (2026-12-01, base commit ef17fcf)
- STEP 1 partial: npm audit (backend, frontend), pip-audit (ocr-service), bandit (ocr-service), gitleaks (history: 0 leaks; working tree: Maps browser key only).
- Raw outputs: `security/raw/` (gitignored — contains unmasked values). Tools: `security/.tools/` (gitignored, on D: because C: is full).
- `security/findings.json` holds SEC-001..SEC-009.

## Environment notes
- **C: drive has ~0.1 GB free** — installs/builds can fail. Free space before continuing.
- Run tools with `TMP`/`TEMP` pointed at `security/.tools/tmp` and `PIP_NO_CACHE_DIR=1`.
- trivy download failed (network); ZAP/docker not available → mark "not run" unless they can be installed.

## Resume here (next steps, in order)
1. Run semgrep: `security/.tools/venv/Scripts/semgrep.exe --config p/owasp-top-ten --config p/typescript --config p/react --config p/python --json -o security/raw/semgrep.json backend/src frontend/src backend/ocr-service` and add findings.
2. STEP 2 manual review (grep-driven): auth (argon2 params, JWT alg/expiry, refresh rotation, cookies), route-by-route RBAC diff, IDOR on driver-owned resources, mass assignment (`...body` into Prisma — e.g. maintenance PATCH, snow PATCH spread `body`), `$queryRaw`, uploads (magic bytes), CSV formula guard, helmet/CORS/rate limits, Socket.IO auth, OCR service exposure, docker-compose ports/non-root.
3. STEP 3 fixes: non-major `npm audit fix` in backend + frontend first; nodemailer upgrade; pillow pin; then manual findings, each with a regression test and `sec(<id>)` commit.
4. STEP 4 re-scan + full tests; STEP 5 HTML → PDF report via Playwright.
