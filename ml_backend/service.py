"""Loopback-only FastAPI service called by the Express application."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .inference import load_model_bundle, predict_records
from .training import train_model

ROOT = Path(__file__).resolve().parent.parent
ARTIFACT = Path(os.getenv("LOG_TRACER_MODEL_PATH", ROOT / "ml_backend" / "artifacts" / "log_tracer_models.joblib"))
METADATA = ARTIFACT.with_suffix(".json")
DATASET = Path(os.getenv("LOG_TRACER_TRAINING_DATA", ROOT / "data" / "development" / "OpenStack_2k.log"))
app = FastAPI(title="Log Tracer ML service", version="1.0.0", docs_url=None, redoc_url=None)


class PredictionRequest(BaseModel):
    records: list[dict[str, Any]] = Field(min_length=1, max_length=100_000)


@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "log-tracer-ml", "modelStatus": "ready" if ARTIFACT.is_file() else "not_trained"}


@app.get("/models")
def models() -> dict[str, Any]:
    if not METADATA.is_file():
        return {"status": "not_trained", "models": [], "message": "Run model training to create a saved model."}
    metadata = json.loads(METADATA.read_text(encoding="utf-8"))
    return {"status": metadata.get("status", "unknown"), "models": [{"name": "Isolation Forest", "role": "unsupervised anomaly detection", "version": metadata.get("version")}, {"name": "K-Means", "role": "log pattern clustering", "version": metadata.get("version")}], "metadata": metadata}


@app.get("/model-performance")
def performance() -> dict[str, Any]:
    if not METADATA.is_file():
        raise HTTPException(status_code=503, detail="No trained model evaluation is available yet.")
    return json.loads(METADATA.read_text(encoding="utf-8"))


@app.post("/predict")
def predict(request: PredictionRequest) -> dict[str, Any]:
    try:
        return predict_records(request.records, str(ARTIFACT))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/train")
def train() -> dict[str, Any]:
    if not DATASET.is_file():
        raise HTTPException(status_code=503, detail="The configured local training dataset is unavailable. See README training instructions.")
    try:
        return train_model(str(DATASET), str(ARTIFACT))
    except (FileNotFoundError, ValueError, OSError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
