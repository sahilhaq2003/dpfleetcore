"""Fuel / toll / expense receipt field extraction from OCR lines (R-FUEL-01..05).

Values are returned as strings exactly as normalized from the text; amounts use '.' decimals.
Currency is only set when the receipt states it — never assumed (R-FUEL-05).
"""
from __future__ import annotations

import re
from typing import Any

import numpy as np
import pytesseract

from .engine import LANGS

SUPPLIERS = [
    "Petro-Canada", "Esso", "Shell", "Ultramar", "Irving", "Couche-Tard", "Circle K", "Sonic", "Crevier", "Harnois",
    "Pioneer", "Husky", "Pilot", "Flying J", "Love's", "TA Petro", "Speedway", "Sunoco", "Mobil", "Chevron",
    "Costco", "Canadian Tire", "Olco", "Eko",
]
AMOUNT = r"(-?\d{1,6}(?:[.,]\d{2}))"


def ocr_lines(gray: np.ndarray) -> list[dict[str, Any]]:
    d = pytesseract.image_to_data(gray, lang=LANGS, config="--oem 1 --psm 6", output_type=pytesseract.Output.DICT)
    lines: dict[tuple[int, int, int], dict[str, Any]] = {}
    for i, t in enumerate(d["text"]):
        if not t.strip() or float(d["conf"][i]) < 0:
            continue
        key = (d["block_num"][i], d["par_num"][i], d["line_num"][i])
        ln = lines.setdefault(key, {"words": [], "confs": [], "y": d["top"][i]})
        ln["words"].append(t)
        ln["confs"].append(float(d["conf"][i]))
    out = [{"text": " ".join(v["words"]), "confidence": round(float(np.mean(v["confs"])), 1), "y": v["y"]} for v in lines.values()]
    return sorted(out, key=lambda x: x["y"])


def _field(value: str | None, line: dict[str, Any] | None, low_conf: float) -> dict[str, Any]:
    if value is None:
        return {"value": None, "confidence": None, "status": "MISSING", "source_line": None}
    conf = line["confidence"] if line else None
    return {"value": value, "confidence": conf, "status": "EXTRACTED" if conf is not None and conf >= low_conf else "LOW_CONFIDENCE", "source_line": line["text"] if line else None}


def _amt(s: str) -> str:
    return s.replace(",", ".")


def parse_receipt(lines: list[dict[str, Any]], low_conf: float = 60.0) -> dict[str, Any]:
    def find(patterns: list[str], group: int = 1, flags: int = re.I) -> tuple[str | None, dict[str, Any] | None]:
        for ln in lines:
            for p in patterns:
                m = re.search(p, ln["text"], flags)
                if m:
                    return m.group(group), ln
        return None, None

    fields: dict[str, Any] = {}
    sup = None
    sup_line = None
    for ln in lines[:8]:
        for s in SUPPLIERS:
            if re.sub(r"[^a-z0-9]", "", s.lower()) in re.sub(r"[^a-z0-9]", "", ln["text"].lower()):
                sup, sup_line = s, ln
                break
        if sup:
            break
    fields["supplier"] = _field(sup, sup_line, low_conf)
    v, ln = find([r"(?:re[cç]u|receipt|facture|invoice|trans(?:action)?|no\.?\s*de\s*transaction|ticket)\s*(?:no\.?|n°|#)?\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{3,})"])
    fields["receipt_number"] = _field(v, ln, low_conf)

    date_val = None
    date_line = None
    for ln in lines:
        m = re.search(r"\b(\d{4})[-/](\d{2})[-/](\d{2})\b", ln["text"])
        if m:
            date_val, date_line = f"{m[1]}-{m[2]}-{m[3]}", ln
            break
        m = re.search(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b", ln["text"])
        if m:
            a, b, y = int(m[1]), int(m[2]), int(m[3])
            y = y + 2000 if y < 100 else y
            if a > 12 >= b:
                date_val = f"{y:04d}-{b:02d}-{a:02d}"
            elif b > 12 >= a:
                date_val = f"{y:04d}-{a:02d}-{b:02d}"
            else:
                date_val = None
                fields["date_ambiguous_raw"] = ln["text"]
            date_line = ln
            break
    fields["date"] = _field(date_val, date_line, low_conf)
    if date_val is None and "date_ambiguous_raw" in fields:
        fields["date"]["status"] = "AMBIGUOUS"

    v, ln = find([r"\b(diesel|ordinaire|regular|super|premium|plus|interm[ée]diaire|d[ée]f|adblue|essence)\b"])
    fields["fuel_type"] = _field(v.lower() if v else None, ln, low_conf)

    v, ln = find([r"(\d{1,4}[.,]\d{1,3})\s*(?:l|litres?|liters?|ltr)\b"])
    fields["litres"] = _field(_amt(v) if v else None, ln, low_conf)
    if v is None:
        g, gl = find([r"(\d{1,4}[.,]\d{1,3})\s*(?:gal|gallons?|usg)\b"])
        fields["gallons_us"] = _field(_amt(g) if g else None, gl, low_conf)

    v, ln = find([r"(\d{1,3}[.,]\d{2,4})\s*\$?\s*/\s*(?:l|litre|liter)\b", r"(?:prix|price)\s*(?:/|par|per)\s*(?:l|litre|liter)\s*[:=]?\s*\$?\s*(\d{1,3}[.,]\d{2,4})"])
    fields["unit_price"] = _field(_amt(v) if v else None, ln, low_conf)

    for key, pats in {
        "subtotal": [rf"(?:sous[- ]?total|sub[- ]?total)\s*[:$]?\s*\$?\s*{AMOUNT}"],
        "gst": [rf"(?:tps|gst)\b[^\d\n]*{AMOUNT}"],
        "qst": [rf"(?:tvq|qst)\b[^\d\n]*{AMOUNT}"],
        "hst": [rf"(?:tvh|hst)\b[^\d\n]*{AMOUNT}"],
        "total": [rf"(?<!sous[- ])(?<!sub[- ])\btotal\b[^\d\n]*{AMOUNT}"],
        "odometer": [r"(?:odom[eè]tre|odometer|odo|kilom[ée]trage)\s*[:#]?\s*(\d{3,7})"],
    }.items():
        v, ln = find(pats)
        fields[key] = _field(_amt(v) if v else None, ln, low_conf)

    cur, cl = find([r"\b(USD|US\s?\$|U\.S\.|CAD|CDN|CA\s?\$)\b"])
    currency = None
    if cur:
        currency = "USD" if re.match(r"US|U\.S", cur, re.I) else "CAD"
    fields["currency"] = _field(currency, cl, low_conf)
    if currency is None:
        fields["currency"]["status"] = "MISSING"
        fields["currency"]["note"] = "Currency not printed; must be confirmed by office (never assumed CAD)."

    # Arithmetic consistency check (helps the reviewer; never auto-corrects).
    checks = []
    try:
        lit, up, tot = fields["litres"]["value"], fields["unit_price"]["value"], fields["total"]["value"]
        if lit and up and tot:
            from decimal import Decimal
            calc = (Decimal(lit) * Decimal(up)).quantize(Decimal("0.01"))
            checks.append({"check": "litres*unit_price≈total", "calculated": str(calc), "total": tot, "ok": abs(calc - Decimal(tot)) <= Decimal("0.05")})
    except Exception:  # noqa: BLE001 — malformed numbers simply skip the check
        pass
    return {"fields": fields, "consistency_checks": checks}
