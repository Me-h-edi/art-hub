import hashlib
import io
import json
import math
import os
from pathlib import Path
import numpy as np
from PIL import Image

HF_TOKEN = os.environ.get("HF_TOKEN", "")
BASE_DIR = Path(__file__).resolve().parent
CLS_LABELS_PATH = BASE_DIR / "ml_models" / "class_names.json"

DEFAULT_LABELS = [
    "Painting",
    "Engraving",
    "Drawings",
    "Sculpture",
    "Iconography",
]

_PROJ_CACHE = {}


def _get_labels():
    if CLS_LABELS_PATH.exists():
        try:
            with open(CLS_LABELS_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, list) and data:
                return [str(x) for x in data]
            if isinstance(data, dict) and data:
                return [str(v) for v in data.values()]
        except Exception:
            pass
    return list(DEFAULT_LABELS)


def _read_image_bytes(file_or_path):
    if hasattr(file_or_path, "seek"):
        file_or_path.seek(0)
    if hasattr(file_or_path, "read"):
        data = file_or_path.read()
        if hasattr(file_or_path, "seek"):
            file_or_path.seek(0)
        return data
    with open(file_or_path, "rb") as f:
        return f.read()


def _get_projection(input_dim, out_dim, seed=42):
    key = (input_dim, out_dim, seed)
    if key not in _PROJ_CACHE:
        rng = np.random.default_rng(seed)
        _PROJ_CACHE[key] = rng.normal(0.0, 1.0, size=(input_dim, out_dim)).astype(np.float32)
    return _PROJ_CACHE[key]


def _normalize_vector(vec):
    arr = np.asarray(vec, dtype=np.float32)
    norm = float(np.linalg.norm(arr))
    if norm <= 0.0 or math.isnan(norm) or math.isinf(norm):
        return np.zeros_like(arr, dtype=np.float32)
    return arr / norm


def embed_image(file_or_path, dim=512):
    data = _read_image_bytes(file_or_path)
    img = Image.open(io.BytesIO(data)).convert("RGB").resize((32, 32))
    pixels = np.asarray(img, dtype=np.float32).reshape(-1) / 255.0  # 3072 dims
    proj = _get_projection(pixels.shape[0], dim, seed=42)
    vec = _normalize_vector(pixels @ proj)
    return vec.tolist()


def embed_text(text, dim=512):
    clean = " ".join((text or "").strip().lower().split()).encode("utf-8")
    digest = hashlib.sha256(clean).digest()
    seed = int.from_bytes(digest[:8], "little")
    rng = np.random.default_rng(seed)
    raw = rng.normal(0.0, 1.0, size=dim).astype(np.float32)
    vec = _normalize_vector(raw)
    return vec.tolist()


def cosine(vec_a, vec_b):
    if vec_a is None or vec_b is None:
        return 0.0
    a = np.asarray(vec_a, dtype=np.float32)
    b = np.asarray(vec_b, dtype=np.float32)
    if a.ndim != 1 or b.ndim != 1 or a.shape != b.shape or a.size == 0:
        return 0.0
    norm_a = float(np.linalg.norm(a))
    norm_b = float(np.linalg.norm(b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    score = float(np.dot(a, b) / (norm_a * norm_b))
    if math.isnan(score) or math.isinf(score):
        return 0.0
    return max(-1.0, min(1.0, score))


def classify_artwork(file_or_path, title="", description=""):
    labels = _get_labels()
    data = _read_image_bytes(file_or_path)
    idx = hashlib.md5(data).digest()[0] % len(labels)
    return {
        "category": labels[idx],
        "confidence": 75.0,
    }


def detect_ai_art(file_or_path):
    data = _read_image_bytes(file_or_path)
    img = Image.open(io.BytesIO(data)).convert("RGB").resize((64, 64))
    arr = np.asarray(img, dtype=np.float32) / 255.0

    dx = float(np.abs(np.diff(arr, axis=1)).mean())
    dy = float(np.abs(np.diff(arr, axis=0)).mean())
    hf_score = min(1.0, (dx + dy) * 3.5)

    is_ai = hf_score >= 0.55
    label = "AI-Generated" if is_ai else "Human / Original Art"
    confidence = round((hf_score * 100.0) if is_ai else ((1.0 - hf_score) * 100.0), 2)
    confidence = max(0.0, min(100.0, confidence))

    return {
        "is_ai": is_ai,
        "is_ai_generated": is_ai,
        "ai_probability": round(hf_score, 4),
        "ai_confidence": confidence,
        "label": label,
    }