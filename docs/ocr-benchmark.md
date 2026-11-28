# OCR benchmark — measured results

Engine: Tesseract 5 (fra+eng, LSTM) + OpenCV preprocessing + template zones. Run: `cd backend && python3 -I ocr-service/benchmark.py`.

**Exact field matches: 4/13**

| File | Field | Reference | OCR output | Tesseract conf. | Status | Match |
|---|---|---|---|---|---|---|
| fmj-ticket-58751.jpeg | ticket_number | "58751" | "22781" | 0.0 | LOW_CONFIDENCE | ❌ |
| fmj-ticket-58751.jpeg | client | "TREXCO" | "= 1 mete - | = —" | 44.6 | LOW_CONFIDENCE | ❌ |
| fmj-ticket-58751.jpeg | site | "DAHI-INC" | "= (lu FN LA 8 TTT" | 40.3 | LOW_CONFIDENCE | ❌ |
| fmj-ticket-58751.jpeg | job_reference | "3064 BOUL ST CHARLES KIRKLAND" | "_ Mesh EPG wie a 7 VP teal vive 406 À" | 31.1 | LOW_CONFIDENCE | ❌ |
| fmj-ticket-58751.jpeg | date | "2026-06-16" | null | None | UNREADABLE | ❌ |
| fmj-ticket-58751.jpeg | start_time | "07:00" | "22" | 11.0 | UNREADABLE | ❌ |
| fmj-ticket-58751.jpeg | end_time | "16:30" | "h" | 0.0 | UNREADABLE | ❌ |
| fmj-ticket-58751.jpeg | hours | "9.5" | null | None | UNREADABLE | ❌ |
| fmj-ticket-58751.jpeg | plate | "LE49228" | "LEGA" | 0.0 | UNREADABLE | ❌ |
| fmj-ticket-58751.jpeg | checkbox:equipment | ["Semi 3SS"] | ["Semi 3SS"] | n/a (fill ratio) |  | ✅ |
| fmj-ticket-58751.jpeg | checkbox:work_type | [] | [] | n/a (fill ratio) |  | ✅ |
| fmj-ticket-58751.jpeg | signature:driver_signature | true | true | n/a (ink ratio) |  | ✅ |
| fmj-ticket-58751.jpeg | signature:client_signature | true | true | n/a (ink ratio) |  | ✅ |

## Interpretation

- **Layout analysis works on the real sample.** Document boundary detection and perspective correction found the ticket. Checkbox detection picked out *Semi 3SS* as the only box ticked, and signature-ink detection found both signatures. Signature presence is not identity verification.
- **Tesseract cannot read this sample's text.** The ticket occupies about 600 px of width in the embedded image, so the pre-printed labels are around 6 px high, the red ticket number is lost to JPEG chroma subsampling, and every handwritten value fails. That matches the requirements document ("no guaranteed handwriting accuracy; manual review is mandatory").
- **Tesseract is reliable on clean printed receipts.** On printed text (the synthetic receipts rendered at test time in `tests/test_ocr.py`), every receipt field extracts correctly with Tesseract confidence of 83–96.
- **The service reports what it actually read.** Unread fields come back as `MISSING`/`UNREADABLE`, and low-confidence reads come back as `LOW_CONFIDENCE`. Nothing is filled in, and every confidence value is Tesseract's own.

## Decisions this forces (see assumptions-and-decisions.md D-12)

1. **Capture quality.** The driver upload screen should capture at full camera resolution, with at least 1,600 px across the ticket, and warn when an upload is smaller. That should matter more than switching engines.
2. **Handwriting engine.** Evaluate a locally hosted handwriting model on 30–50 representative tickets supplied by the office. Candidates are PaddleOCR PP-OCRv4 (Apache-2.0) and TrOCR-base-handwritten (MIT). Neither could be installed in this build session because package downloads were disabled. The template-zone architecture is engine-agnostic: each zone crop can be sent to whichever recognizer wins.
3. **Template calibration.** The `fmj_ticket_v1` zones were calibrated from one photo. Recalibrate them on flat scans and confirm the field labels with the office (R-SRC-02).
