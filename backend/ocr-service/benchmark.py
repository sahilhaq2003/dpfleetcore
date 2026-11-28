"""OCR benchmark against human reference transcriptions.

Usage:  python -I ocr-service/benchmark.py [--out ../docs/ocr-benchmark.md]

Reference values are a human reading of the supplied photos. Per the requirements
(Appendix A/B) they are reference evidence, not guaranteed ground truth.
Add representative tickets/receipts to tests/fixtures/benchmark.json as the office supplies them (D-12).
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))

from veloce_ocr.engine import load_template, read_template  # noqa: E402
from veloce_ocr.preprocess import load_image, prepare  # noqa: E402

CASES = [
    {
        "file": "fmj-ticket-58751.jpeg",
        "template": "fmj_ticket_v1",
        "source": "Requirements doc Appendix B (phone photo embedded as 709×1536 JPEG)",
        "reference": {
            "ticket_number": "58751", "client": "TREXCO", "site": "DAHI-INC", "job_reference": "3064 BOUL ST CHARLES KIRKLAND",
            "date": "2026-06-16", "start_time": "07:00", "end_time": "16:30", "hours": "9.5", "plate": "LE49228",
            "checkbox:equipment": ["Semi 3SS"], "checkbox:work_type": [], "signature:driver_signature": True, "signature:client_signature": True,
        },
    },
]


def norm(v: object) -> str:
    return "".join(ch for ch in str(v).upper() if ch.isalnum())


def run() -> list[dict]:
    rows = []
    for case in CASES:
        t0 = time.monotonic()
        prep = prepare(load_image((HERE / "tests" / "fixtures" / case["file"]).read_bytes()))
        r = read_template(prep, load_template(case["template"]))
        ms = int((time.monotonic() - t0) * 1000)
        for key, ref in case["reference"].items():
            if key.startswith("checkbox:"):
                got = r["checkboxes"][key.split(":", 1)[1]]["checked"]
                rows.append({"file": case["file"], "field": key, "reference": ref, "ocr": got, "confidence": "n/a (fill ratio)", "status": "", "match": got == ref, "ms": ms})
            elif key.startswith("signature:"):
                got = r["signatures"][key.split(":", 1)[1]]["present"]
                rows.append({"file": case["file"], "field": key, "reference": ref, "ocr": got, "confidence": "n/a (ink ratio)", "status": "", "match": got == ref, "ms": ms})
            else:
                f = r["fields"][key]
                rows.append({"file": case["file"], "field": key, "reference": ref, "ocr": f["value"] if f["value"] is not None else f["raw"], "confidence": f["confidence"], "status": f["status"], "match": f["value"] is not None and norm(f["value"]) == norm(ref), "ms": ms})
    return rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    args = ap.parse_args()
    rows = run()
    ok = sum(r["match"] for r in rows)
    md = ["# OCR benchmark — measured results", "", f"Engine: Tesseract 5 (fra+eng, LSTM) + OpenCV preprocessing + template zones. Run: `cd backend && python3 -I ocr-service/benchmark.py`.", "",
          f"**Exact field matches: {ok}/{len(rows)}**", "", "| File | Field | Reference | OCR output | Tesseract conf. | Status | Match |", "|---|---|---|---|---|---|---|"]
    for r in rows:
        md.append(f"| {r['file']} | {r['field']} | {json.dumps(r['reference'], ensure_ascii=False)} | {json.dumps(r['ocr'], ensure_ascii=False)} | {r['confidence']} | {r['status']} | {'✅' if r['match'] else '❌'} |")
    text = "\n".join(md) + "\n"
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
