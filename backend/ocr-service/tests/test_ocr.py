"""OCR service tests.

Real document: the FMJ ticket photo from the requirements document (Appendix B).
Synthetic receipts are rendered at test time with PIL to exercise the printed-text
pipeline deterministically; they are test fixtures, never operational data.
"""
from __future__ import annotations

import io
from pathlib import Path

import cv2
import numpy as np
import pytest
from PIL import Image, ImageDraw, ImageFont

from veloce_ocr.app import create_app, process, sniff
from veloce_ocr.engine import load_template, read_template
from veloce_ocr.preprocess import dhash, load_image, prepare

FIX = Path(__file__).parent / "fixtures"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"


def render_receipt(lines: list[str], angle: float = 0.0) -> bytes:
    font = ImageFont.truetype(FONT, 30)
    img = Image.new("RGB", (900, 70 + 48 * len(lines)), "white")
    d = ImageDraw.Draw(img)
    for i, t in enumerate(lines):
        d.text((40, 35 + 48 * i), t, fill="black", font=font)
    if angle:
        img = img.rotate(angle, expand=True, fillcolor="white")
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=90)
    return buf.getvalue()


@pytest.fixture(scope="module")
def ticket() -> dict:
    prep = prepare(load_image((FIX / "fmj-ticket-58751.jpeg").read_bytes()))
    return {"prep": prep, "result": read_template(prep, load_template("fmj_ticket_v1"))}


def test_ticket_document_boundary_and_perspective(ticket: dict) -> None:
    assert "document_boundary+perspective" in ticket["prep"].steps
    h, w = ticket["prep"].color.shape[:2]
    assert 1.05 < h / w < 1.30  # FMJ ticket aspect ≈ 1.155


def test_ticket_checkboxes_detect_semi_3ss_only(ticket: dict) -> None:
    cb = ticket["result"]["checkboxes"]
    assert cb["equipment"]["checked"] == ["Semi 3SS"]
    assert cb["equipment"]["status"] == "EXTRACTED"
    assert cb["work_type"]["checked"] == []          # no work type ticked on this ticket
    assert cb["option"]["checked"] == []


def test_ticket_signature_presence_is_not_identity(ticket: dict) -> None:
    sig = ticket["result"]["signatures"]
    assert sig["driver_signature"]["present"] and sig["client_signature"]["present"]
    assert sig["client_signature"]["identity_verified"] is False


def test_ticket_text_fields_never_fabricated(ticket: dict) -> None:
    for name, f in ticket["result"]["fields"].items():
        assert f["status"] in {"EXTRACTED", "LOW_CONFIDENCE", "MISSING", "UNREADABLE"}, name
        if f["value"] is None:
            assert f["status"] in {"MISSING", "UNREADABLE"}
        if f["confidence"] is not None:
            assert 0 <= f["confidence"] <= 100


def test_fuel_receipt_printed_cad() -> None:
    data = render_receipt([
        "PETRO-CANADA", "STATION 1234 DORVAL QC", "RECU NO: A55821", "DATE: 2026-11-30 06:12",
        "DIESEL", "412.537 L @ 1.789 $/L", "SOUS-TOTAL 640.61", "TPS 32.03", "TVQ 63.90", "TOTAL 738.03",
    ])
    out = process(data, "FUEL_RECEIPT", None)
    f = out["pages"][0]["receipt"]["fields"]
    assert f["supplier"]["value"] == "Petro-Canada"
    assert f["receipt_number"]["value"] == "A55821"
    assert f["date"]["value"] == "2026-11-30"
    assert f["fuel_type"]["value"] == "diesel"
    assert f["litres"]["value"] == "412.537"
    assert f["unit_price"]["value"] == "1.789"
    assert f["subtotal"]["value"] == "640.61"
    assert f["gst"]["value"] == "32.03"
    assert f["qst"]["value"] == "63.90"
    assert f["total"]["value"] == "738.03"
    assert f["currency"]["value"] is None and f["currency"]["status"] == "MISSING"  # never assumed CAD
    assert out["pages"][0]["receipt"]["consistency_checks"][0]["ok"] is True
    assert all(0 <= f[k]["confidence"] <= 100 for k in ("litres", "total"))


def test_us_receipt_currency_and_gallons_not_converted_silently() -> None:
    data = render_receipt(["PILOT TRAVEL CENTER", "PLATTSBURGH NY", "TRANSACTION # 88123", "11/29/2026", "DIESEL 52.300 GAL", "TOTAL USD 214.43"], angle=2.0)
    f = process(data, "FUEL_RECEIPT", None)["pages"][0]["receipt"]["fields"]
    assert f["supplier"]["value"] == "Pilot"
    assert f["currency"]["value"] == "USD"
    assert f["date"]["value"] == "2026-11-29"
    assert f["litres"]["value"] is None
    assert f["gallons_us"]["value"] == "52.300"
    assert f["total"]["value"] == "214.43"


def test_ambiguous_receipt_date_is_flagged() -> None:
    f = process(render_receipt(["ESSO", "05/06/2026", "TOTAL 50.00"]), "FUEL_RECEIPT", None)["pages"][0]["receipt"]["fields"]
    assert f["date"]["value"] is None and f["date"]["status"] == "AMBIGUOUS"


def test_near_duplicate_image_hash() -> None:
    raw = (FIX / "fmj-ticket-58751.jpeg").read_bytes()
    a = load_image(raw)
    ok, enc = cv2.imencode(".jpg", a, [cv2.IMWRITE_JPEG_QUALITY, 55])
    b = cv2.resize(cv2.imdecode(enc, cv2.IMREAD_COLOR), None, fx=0.8, fy=0.8)
    other = load_image((FIX / "registre-allege-2026-07.jpg").read_bytes())
    dist = lambda x, y: bin(int(x, 16) ^ int(y, 16)).count("1")  # noqa: E731
    assert dist(dhash(a), dhash(b)) <= 6
    assert dist(dhash(a), dhash(other)) > 6


def test_sniff_rejects_disguised_files() -> None:
    assert sniff(b"MZ\x90\x00 fake exe") is None
    assert sniff(b"%PDF-1.7") == "application/pdf"


def test_http_auth_and_validation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OCR_INTERNAL_TOKEN", "test-token")
    c = create_app().test_client()
    assert c.get("/health").status_code == 200
    assert c.post("/v1/ocr").status_code == 401
    h = {"X-Internal-Token": "test-token"}
    assert c.post("/v1/ocr", headers=h, data={}).status_code == 400
    bad = c.post("/v1/ocr", headers=h, data={"file": (io.BytesIO(b"MZ not an image"), "x.jpg"), "document_type": "FUEL_RECEIPT"})
    assert bad.status_code == 415
    ok = c.post("/v1/ocr", headers=h, data={"file": (io.BytesIO((FIX / "fmj-ticket-58751.jpeg").read_bytes()), "t.jpeg"), "document_type": "JOB_TICKET", "template": "fmj_ticket_v1"})
    assert ok.status_code == 200
    body = ok.get_json()
    assert len(body["sha256"]) == 64
    assert body["pages"][0]["template_result"]["checkboxes"]["equipment"]["checked"] == ["Semi 3SS"]
    assert c.post("/v1/ocr", headers=h, data={"file": (io.BytesIO(b"\xff\xd8\xff" + b"0" * 10), "t.jpg"), "document_type": "JOB_TICKET", "template": "../etc"}).status_code == 400


def test_corrupt_image_behind_valid_signature(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OCR_INTERNAL_TOKEN", "t")
    c = create_app().test_client()
    r = c.post("/v1/ocr", headers={"X-Internal-Token": "t"}, data={"file": (io.BytesIO(b"\xff\xd8\xff" + b"0" * 10), "t.jpg"), "document_type": "OTHER"})
    assert r.status_code == 422
