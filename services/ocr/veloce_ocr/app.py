"""Internal OCR HTTP service. Not exposed publicly: bound to the private Docker network and
protected by a shared internal token. The Node API (BullMQ worker) is its only client.

Run (dev):   OCR_INTERNAL_TOKEN=... python -m veloce_ocr.app
Run (prod):  gunicorn -w 2 -t 120 -b 0.0.0.0:8081 'veloce_ocr.app:create_app()'
"""
from __future__ import annotations

import hashlib
import hmac
import os
import time
from io import BytesIO
from typing import Any

import pytesseract
from flask import Flask, jsonify, request

from .engine import full_text, load_template, read_template
from .preprocess import dhash, load_image, prepare
from .receipt import ocr_lines, parse_receipt

MAX_BYTES = int(os.environ.get("OCR_MAX_BYTES", 15 * 1024 * 1024))
MAX_PDF_PAGES = int(os.environ.get("OCR_MAX_PDF_PAGES", 10))
LOW_CONF = float(os.environ.get("OCR_LOW_CONFIDENCE", 60))
DOC_TYPES = {"JOB_TICKET", "FUEL_RECEIPT", "TOLL_RECEIPT", "PARKING_RECEIPT", "WEIGHT_SLIP", "TIMESHEET_PROOF", "OTHER"}


def sniff(data: bytes) -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"%PDF":
        return "application/pdf"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[4:12] in (b"ftypheic", b"ftypheix", b"ftypmif1", b"ftyphevc"):
        return "image/heic"
    return None


def pdf_pages(data: bytes) -> list[Any]:
    import cv2
    import numpy as np
    import pypdfium2 as pdfium

    pdf = pdfium.PdfDocument(BytesIO(data))
    pages = []
    for i in range(min(len(pdf), MAX_PDF_PAGES)):
        pil = pdf[i].render(scale=200 / 72).to_pil().convert("RGB")
        pages.append(cv2.cvtColor(np.asarray(pil), cv2.COLOR_RGB2BGR))
    return pages


def process(data: bytes, doc_type: str, template_id: str | None) -> dict[str, Any]:
    mime = sniff(data)
    if mime is None:
        raise ValueError("UNSUPPORTED_FILE_TYPE")
    if mime == "image/heic":
        raise ValueError("HEIC_NOT_SUPPORTED_CONVERT_ON_DEVICE")
    template = load_template(template_id) if (doc_type == "JOB_TICKET" and template_id) else None
    try:
        images = pdf_pages(data) if mime == "application/pdf" else [load_image(data)]
    except Exception as exc:  # corrupt file behind a valid signature
        raise ValueError("UNREADABLE_FILE") from exc
    started = time.monotonic()
    pages = []
    for img in images:
        prep = prepare(img)
        page: dict[str, Any] = {"preprocessing": prep.steps, "dhash": dhash(img)}
        if template is not None:
            page["template_result"] = read_template(prep, template, LOW_CONF)
        lines = ocr_lines(prep.gray)
        page["lines"] = lines
        if doc_type in {"FUEL_RECEIPT", "TOLL_RECEIPT", "PARKING_RECEIPT"}:
            page["receipt"] = parse_receipt(lines, LOW_CONF)
        if doc_type not in {"JOB_TICKET"} or not template_id:
            ft = full_text(prep)
            page["text"] = ft["text"]
            page["mean_confidence"] = ft["mean_confidence"]
        pages.append(page)
    return {
        "engine": {"name": "tesseract", "version": str(pytesseract.get_tesseract_version()), "languages": "fra+eng", "low_confidence_threshold": LOW_CONF},
        "mime": mime,
        "sha256": hashlib.sha256(data).hexdigest(),
        "document_type": doc_type,
        "pages": pages,
        "duration_ms": int((time.monotonic() - started) * 1000),
        "handwriting_notice": "Tesseract is not a handwriting engine; handwritten fields require human verification.",
    }


def create_app() -> Flask:
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = MAX_BYTES + 1024 * 64
    token = os.environ.get("OCR_INTERNAL_TOKEN", "")

    @app.before_request
    def auth() -> Any:
        if request.path == "/health":
            return None
        supplied = request.headers.get("X-Internal-Token", "")
        if not token or not hmac.compare_digest(supplied.encode(), token.encode()):
            return jsonify(error="UNAUTHORIZED"), 401
        return None

    @app.get("/health")
    def health() -> Any:
        try:
            return jsonify(status="ok", tesseract=str(pytesseract.get_tesseract_version()), languages=pytesseract.get_languages())
        except Exception as exc:  # noqa: BLE001
            return jsonify(status="degraded", error=str(exc)), 503

    @app.post("/v1/ocr")
    def ocr() -> Any:
        f = request.files.get("file")
        doc_type = request.form.get("document_type", "OTHER")
        template_id = request.form.get("template") or None
        if f is None:
            return jsonify(error="FILE_REQUIRED"), 400
        if doc_type not in DOC_TYPES:
            return jsonify(error="INVALID_DOCUMENT_TYPE"), 400
        data = f.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            return jsonify(error="FILE_TOO_LARGE"), 413
        try:
            return jsonify(process(data, doc_type, template_id))
        except ValueError as exc:
            code = 415 if "SUPPORTED" in str(exc) else 422 if str(exc) == "UNREADABLE_FILE" else 400
            return jsonify(error=str(exc)), code
        except FileNotFoundError:
            return jsonify(error="UNKNOWN_TEMPLATE"), 400

    return app


if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=int(os.environ.get("OCR_PORT", 8081)))
