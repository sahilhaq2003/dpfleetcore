"""Image preprocessing for photographed job tickets and receipts (MDP §20).

Every step is optional and recorded, so the review UI can show what was done.
The ORIGINAL upload is never modified; these functions return new arrays.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from io import BytesIO

import cv2
import numpy as np
from PIL import Image, ImageOps


@dataclass
class Prepared:
    color: np.ndarray            # BGR, document-cropped and deskewed (for checkbox / signature analysis)
    gray: np.ndarray             # contrast-enhanced grayscale (for OCR)
    binary: np.ndarray           # adaptive threshold (alternate OCR pass)
    steps: list[str] = field(default_factory=list)
    scale: float = 1.0


def load_image(data: bytes) -> np.ndarray:
    """Decode bytes → BGR array, honouring EXIF orientation (phone photos)."""
    im = Image.open(BytesIO(data))
    im = ImageOps.exif_transpose(im).convert("RGB")
    return cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR)


def _order(pts: np.ndarray) -> np.ndarray:
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1).ravel()
    return np.array([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]], dtype="float32")


def find_document(bgr: np.ndarray) -> np.ndarray | None:
    """Largest bright quadrilateral covering ≥ 15 % of the frame (paper on a desk)."""
    h, w = bgr.shape[:2]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    # Paper: low saturation, high value. Works for white/pale-blue ticket stock on wood or dark desks.
    mask = cv2.inRange(hsv, (0, 0, 150), (180, 70, 255))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    best = None
    for c in sorted(contours, key=cv2.contourArea, reverse=True)[:5]:
        area = cv2.contourArea(c)
        if area < 0.15 * w * h:
            break
        approx = cv2.approxPolyDP(c, 0.02 * cv2.arcLength(c, True), True)
        if len(approx) == 4:
            best = approx.reshape(4, 2).astype("float32")
            break
        rect = cv2.minAreaRect(c)
        best = cv2.boxPoints(rect).astype("float32")
        break
    return best


def warp(bgr: np.ndarray, quad: np.ndarray) -> np.ndarray:
    tl, tr, br, bl = _order(quad)
    wdt = int(max(np.linalg.norm(br - bl), np.linalg.norm(tr - tl)))
    hgt = int(max(np.linalg.norm(tr - br), np.linalg.norm(tl - bl)))
    dst = np.array([[0, 0], [wdt - 1, 0], [wdt - 1, hgt - 1], [0, hgt - 1]], dtype="float32")
    m = cv2.getPerspectiveTransform(np.array([tl, tr, br, bl]), dst)
    return cv2.warpPerspective(bgr, m, (wdt, hgt), flags=cv2.INTER_CUBIC)


def deskew_angle(gray: np.ndarray) -> float:
    """Dominant text-line angle from long horizontal strokes (Hough), clamped to ±15°."""
    edges = cv2.Canny(gray, 50, 150)
    lines = cv2.HoughLinesP(edges, 1, np.pi / 720, threshold=120, minLineLength=gray.shape[1] // 3, maxLineGap=10)
    if lines is None:
        return 0.0
    angles = [np.degrees(np.arctan2(y2 - y1, x2 - x1)) for x1, y1, x2, y2 in lines[:, 0]]
    angles = [a for a in angles if abs(a) < 15]
    return float(np.median(angles)) if angles else 0.0


def rotate(img: np.ndarray, angle: float) -> np.ndarray:
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def prepare(bgr: np.ndarray, target_width: int = 1800) -> Prepared:
    steps: list[str] = []
    quad = find_document(bgr)
    if quad is not None:
        bgr = warp(bgr, quad)
        steps.append("document_boundary+perspective")
    scale = 1.0
    if bgr.shape[1] < target_width:
        scale = target_width / bgr.shape[1]
        bgr = cv2.resize(bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
        steps.append(f"upscale x{scale:.2f}")
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    angle = deskew_angle(gray)
    if abs(angle) > 0.3:
        bgr = rotate(bgr, angle)
        gray = rotate(gray, angle)
        steps.append(f"deskew {angle:.1f}°")
    gray = cv2.fastNlMeansDenoising(gray, None, h=10, templateWindowSize=7, searchWindowSize=21)
    steps.append("denoise")
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    gray = clahe.apply(gray)
    steps.append("clahe")
    sharp = cv2.addWeighted(gray, 1.5, cv2.GaussianBlur(gray, (0, 0), 3), -0.5, 0)
    steps.append("unsharp")
    binary = cv2.adaptiveThreshold(sharp, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 41, 15)
    steps.append("adaptive_threshold")
    return Prepared(color=bgr, gray=sharp, binary=binary, steps=steps, scale=scale)


def dhash(bgr: np.ndarray, size: int = 8) -> str:
    """64-bit difference hash for near-duplicate image detection (compare by Hamming distance)."""
    g = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY) if bgr.ndim == 3 else bgr
    small = cv2.resize(g, (size + 1, size), interpolation=cv2.INTER_AREA)
    bits = (small[:, 1:] > small[:, :-1]).flatten()
    return "".join(f"{int(''.join('1' if b else '0' for b in bits[i:i + 4]), 2):x}" for i in range(0, 64, 4))
