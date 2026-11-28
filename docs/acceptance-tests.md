# Acceptance Tests

Mapped from requirements §07 (doc tests 1–9) and MDP §36 (AT-10 and AT-11 split out of doc test 9). "Domain" means the business logic is verified by automated tests. "E2E" means the full Playwright test against the real web app, API and MySQL, which cannot exist until the API and web app are built.

| AT | Scenario | Domain-level evidence (executed) | E2E status |
|---|---|---|---|
| AT-01 | Parse the three supplied SMS without inventing information | `sms.test.ts` AT-01a/b/c: all expected fields and flags; plus 9 unseen-message tests (injection, relative dates, missing year, DD/MM ambiguity, weekday mismatch, mixed billing, sparse message, fuzzy client, custom dictionaries) | Not started |
| AT-02 | Assign two trucks to one job; notify each driver; no acceptance step | `core.test.ts`: no accept/reject transition; duplicate-assignment block; aggregate status | Not started |
| AT-03 | Start, multiple breaks, finish | `core.test.ts`: 11.50 h example; two breaks + travel; invalid sequences rejected | Not started |
| AT-04 | Overnight + offline sync | `core.test.ts`: 20:30→04:30 = 8.00; DST nights; out-of-order batch; replay = DUPLICATE; reassigned/cancelled = CONFLICT | Not started (also needs a real offline/online Playwright test) |
| AT-05 | Upload ticket + fuel receipt; OCR; correct; detect duplicates | `test_ocr.py`: real FMJ ticket processed (boundary, checkboxes, signatures); printed CAD and USD receipts parsed; near-duplicate hash; `core.test.ts` ticket/receipt duplicate keys | Not started |
| AT-06 | Export verified rows with correct numeric units | `core.test.ts`: verified-only, one row per ticket, numeric validation, formula-injection guard, CRLF/quoting | Not started (XLSX needs ExcelJS) |
| AT-07 | Approve timesheet; block unauthorized edits | `core.test.ts`: approved lock, reopen requires permission + reason | Not started |
| AT-08 | Truck in garage → warn/block dispatch → release | `core.test.ts`: in-garage warns, out-of-service blocks, completion ≠ release, release requires `trucks.release` | Not started |
| AT-09 | Driver isolation; office-wide visibility | `core.test.ts`: `canAccessDriverResource` driver/office/garage cases | Not started |
| AT-10 | French and English screens | `i18n.test.ts`: identical key sets; every engine reason/status translated | Not started |
| AT-11 | GPS permission failure handling | — (browser/device behaviour) | Not started · Device testing |

## Executed results (2026-11-28, build environment)

```
backend/tests/domain   node --test   59 tests, 59 pass, 0 fail   (tsc --noEmit: 0 errors)
backend/ocr-service    pytest        11 tests, 11 pass, 0 fail
OCR benchmark          FMJ ticket    4/13 fields exact; see ocr-benchmark.md
LLM benchmark          not run       no Ollama instance available
```
