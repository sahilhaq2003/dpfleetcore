"""OCR engine: Tesseract (fra+eng) over preprocessed images, plus form-template zone reading.

Confidence values are Tesseract's own per-word confidences (0-100). Nothing is invented:
fields with no reading are returned as None with status MISSING; checkbox and signature
results report the measured ink ratio, not a fabricated confidence.
"""
from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pytesseract

from .preprocess import Prepared

TEMPLATES = Path(__file__).parent / "templates"
LANGS = "fra+eng"


@dataclass
class FieldResult:
    value: str | None
    raw: str | None
    confidence: float | None          # mean Tesseract word confidence, None when not applicable
    status: str                        # EXTRACTED | LOW_CONFIDENCE | MISSING | UNREADABLE
    box: list[float] | None = None     # normalized zone, for highlight in the review UI
    method: str = "tesseract"
    measurements: dict[str, float] = field(default_factory=dict)


def tesseract_words(img: np.ndarray, psm: int = 11, whitelist: str | None = None) -> list[dict[str, Any]]:
    cfg = f"--oem 1 --psm {psm}"
    if whitelist:
        cfg += f" -c tessedit_char_whitelist={whitelist}"
    d = pytesseract.image_to_data(img, lang=LANGS, config=cfg, output_type=pytesseract.Output.DICT)
    out = []
    for i, txt in enumerate(d["text"]):
        conf = float(d["conf"][i])
        if txt.strip() and conf >= 0:
            out.append({"text": txt, "conf": conf, "x": d["left"][i], "y": d["top"][i], "w": d["width"][i], "h": d["height"][i]})
    return out


def full_text(prep: Prepared) -> dict[str, Any]:
    """Whole-page OCR (used for receipts and as a fallback for unknown forms)."""
    words = tesseract_words(prep.gray, psm=11)
    text = pytesseract.image_to_string(prep.gray, lang=LANGS, config="--oem 1 --psm 6")
    confs = [w["conf"] for w in words]
    return {"text": text, "words": words, "mean_confidence": float(np.mean(confs)) if confs else None}


def load_template(template_id: str) -> dict[str, Any]:
    if not re.fullmatch(r"[a-z0-9_]+", template_id):
        raise ValueError("invalid template id")
    return json.loads((TEMPLATES / f"{template_id}.json").read_text(encoding="utf-8"))


def _crop(img: np.ndarray, box: list[float], pad: float = 0.0) -> np.ndarray:
    h, w = img.shape[:2]
    x0, y0, x1, y1 = box
    return img[max(0, int((y0 - pad) * h)):min(h, int((y1 + pad) * h)), max(0, int((x0 - pad) * w)):min(w, int((x1 + pad) * w))]


def _remove_lines(binary_inv: np.ndarray) -> np.ndarray:
    """Remove printed rules / cell borders so handwriting remains."""
    h, w = binary_inv.shape
    horiz = cv2.morphologyEx(binary_inv, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (max(15, w // 4), 1)))
    vert = cv2.morphologyEx(binary_inv, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, max(15, h // 2))))
    return cv2.subtract(binary_inv, cv2.bitwise_or(horiz, vert))


def _ink(gray_zone: np.ndarray) -> np.ndarray:
    _, inv = cv2.threshold(gray_zone, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    return inv


def read_zone(prep: Prepared, spec: dict[str, Any], low_conf: float) -> FieldResult:
    zone = _crop(prep.gray, spec["box"])
    if zone.size == 0:
        return FieldResult(None, None, None, "MISSING", spec["box"])
    inv = _remove_lines(_ink(zone))
    ink_ratio = float(np.count_nonzero(inv)) / inv.size
    if ink_ratio < 0.004:
        return FieldResult(None, None, None, "MISSING", spec["box"], measurements={"ink_ratio": round(ink_ratio, 4)})
    clean = cv2.bitwise_not(inv)
    clean = cv2.copyMakeBorder(clean, 20, 20, 20, 20, cv2.BORDER_CONSTANT, value=255)
    words = tesseract_words(clean, psm=spec.get("psm", 7), whitelist=spec.get("whitelist"))
    raw = " ".join(w["text"] for w in words).strip()
    if not raw:
        return FieldResult(None, None, None, "UNREADABLE", spec["box"], measurements={"ink_ratio": round(ink_ratio, 4)})
    conf = float(np.mean([w["conf"] for w in words]))
    value = normalize(spec.get("kind", "text"), raw)
    status = "EXTRACTED" if value is not None and conf >= low_conf else ("LOW_CONFIDENCE" if value is not None else "UNREADABLE")
    return FieldResult(value, raw, round(conf, 1), status, spec["box"], measurements={"ink_ratio": round(ink_ratio, 4)})


def normalize(kind: str, raw: str) -> str | None:
    s = raw.strip()
    if kind == "digits":
        d = re.sub(r"\D", "", s)
        return d or None
    if kind == "date":
        m = re.search(r"(\d{1,2})\D+(\d{1,2})\D+(\d{4}|\d{2})", s)
        if not m:
            return None
        d, mo, y = int(m[1]), int(m[2]), int(m[3])
        y = y + 2000 if y < 100 else y
        if not (1 <= d <= 31 and 1 <= mo <= 12):
            return None
        return f"{y:04d}-{mo:02d}-{d:02d}"           # tickets are DD/MM/YYYY (Quebec)
    if kind == "time":
        m = re.search(r"(\d{1,2})\s*[:,.hH]?\s*(\d{2})", s)
        if not m or int(m[1]) > 23 or int(m[2]) > 59:
            return None
        return f"{int(m[1]):02d}:{m[2]}"
    if kind == "decimal":
        m = re.search(r"\d+(?:[.,]\d+)?", s)
        return m[0].replace(",", ".") if m else None
    if kind == "plate":
        p = re.sub(r"[^A-Z0-9]", "", s.upper())
        return p if 5 <= len(p) <= 8 else None
    return re.sub(r"\s+", " ", s) or None


def checkbox_states(prep: Prepared, groups: dict[str, dict[str, list[float]]]) -> dict[str, dict[str, Any]]:
    """Fill ratio of each box interior; a box is CHECKED when clearly darker than its group's median."""
    out: dict[str, dict[str, Any]] = {}
    for gname, boxes in groups.items():
        ratios: dict[str, float] = {}
        for label, box in boxes.items():
            zone = _crop(prep.gray, box)
            h, w = zone.shape[:2]
            inner = zone[int(h * 0.25):int(h * 0.75), int(w * 0.25):int(w * 0.75)]
            inv = _ink(zone)[int(h * 0.25):int(h * 0.75), int(w * 0.25):int(w * 0.75)] if inner.size else inner
            ratios[label] = float(np.count_nonzero(inv)) / inv.size if inv.size else 0.0
        med = float(np.median(list(ratios.values())))
        checked = [k for k, r in ratios.items() if r > 0.15 and r > 2.0 * max(med, 0.02)]
        out[gname] = {
            "checked": checked,
            "status": "EXTRACTED" if len(checked) == 1 else ("MISSING" if not checked else "AMBIGUOUS"),
            "fill_ratios": {k: round(v, 3) for k, v in ratios.items()},
            "method": "checkbox_fill_ratio",
        }
    return out


def signature_presence(prep: Prepared, zones: dict[str, list[float]]) -> dict[str, dict[str, Any]]:
    """Ink presence only. Presence of a mark is NOT identity verification (R-OCR-03)."""
    out = {}
    for name, box in zones.items():
        inv = _remove_lines(_ink(_crop(prep.gray, box)))
        ratio = float(np.count_nonzero(inv)) / inv.size
        out[name] = {"present": ratio > 0.02, "ink_ratio": round(ratio, 4), "method": "ink_ratio", "identity_verified": False}
    return out


def read_template(prep: Prepared, template: dict[str, Any], low_conf: float = 60.0) -> dict[str, Any]:
    fields = {name: asdict(read_zone(prep, spec, low_conf)) for name, spec in template["text_zones"].items()}
    return {
        "template": template["id"],
        "issuer": template.get("issuer"),
        "fields": fields,
        "checkboxes": checkbox_states(prep, template.get("checkbox_groups", {})),
        "signatures": signature_presence(prep, template.get("signature_zones", {})),
    }
