"""Inference helpers for saved Log Tracer model bundles."""

from __future__ import annotations

from collections import Counter
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import json

from .features import feature_frame


def load_model_bundle(artifact_path: str) -> dict[str, Any]:
    path = Path(artifact_path)
    if not path.is_file():
        raise FileNotFoundError("The saved Log Tracer model is unavailable. Run the documented training command first.")
    return joblib.load(path)


def predict_records(records: list[dict[str, Any]], artifact_path: str) -> dict[str, Any]:
    if not records:
        raise ValueError("No parsed log records were provided for ML inference.")
    bundle = load_model_bundle(artifact_path)
    frame = feature_frame(records)
    matrix = bundle["feature_pipeline"].transform(frame)
    raw_scores = -bundle["isolation_forest"].decision_function(matrix)
    threshold = float(bundle["isolation_threshold"])
    cluster_ids = bundle["kmeans"].predict(matrix)
    supervised_labels = None
    supervised_probabilities = None
    if "supervised_model" in bundle:
        supervised_model = bundle["supervised_model"]
        supervised_labels = supervised_model.predict(frame).tolist()
        if hasattr(supervised_model, "predict_proba"):
            supervised_probabilities = supervised_model.predict_proba(frame)

    low = float(bundle["training_score_min"])
    high = float(bundle["training_score_max"])
    cluster_sizes = Counter(int(value) for value in cluster_ids)
    predictions = []
    for index, (score, cluster_id) in enumerate(zip(raw_scores, cluster_ids, strict=True)):
        prediction: dict[str, Any] = {
            "index": index,
            "anomalyScore": round(float(np.clip((score - low) / max(high - low, 1e-9), 0, 1)), 6),
            "isAnomaly": bool(score >= threshold),
            "rawAnomalyScore": round(float(score), 8),
            "clusterId": int(cluster_id),
            "clusterSize": int(cluster_sizes[int(cluster_id)]),
        }
        if supervised_labels is not None:
            prediction["supervisedCategory"] = str(supervised_labels[index])
            if supervised_probabilities is not None:
                prediction["supervisedConfidence"] = round(float(np.max(supervised_probabilities[index])), 6)
        predictions.append(prediction)
    return {
        "model": {
            "name": "Isolation Forest + K-Means",
            "version": bundle["metadata"]["version"],
            "artifactSha256": json.loads(Path(artifact_path).with_suffix(".json").read_text(encoding="utf-8")).get("artifactSha256"),
            "evaluationType": bundle["metadata"]["trainingMetrics"]["evaluationType"],
            "threshold": threshold,
            "trainingEvaluation": {
                "datasetRecords": bundle["metadata"]["trainingMetrics"]["datasetRecords"],
                "validationRecords": bundle["metadata"]["trainingMetrics"]["validationRecords"],
                "holdoutRecords": bundle["metadata"]["trainingMetrics"]["holdoutRecords"],
                "holdoutFlaggedCount": bundle["metadata"]["trainingMetrics"]["isolationForest"]["holdoutFlaggedCount"],
                "holdoutFlaggedFraction": bundle["metadata"]["trainingMetrics"]["isolationForest"]["holdoutFlaggedFraction"],
                "kMeansHoldoutSilhouette": bundle["metadata"]["trainingMetrics"]["kMeans"]["holdoutSilhouette"],
                "kMeansValidationSilhouette": bundle["metadata"]["trainingMetrics"]["kMeans"]["validationSilhouette"],
                "trainingSeconds": bundle["metadata"]["trainingMetrics"]["trainingSeconds"],
                "labelAvailability": bundle["metadata"]["trainingMetrics"]["labelAvailability"],
                "featureGroups": bundle["metadata"]["trainingMetrics"]["featureGroups"],
            },
        },
        "predictions": predictions,
        "clusterSummary": [
            {"clusterId": int(cluster_id), "recordCount": int(size)}
            for cluster_id, size in sorted(cluster_sizes.items())
        ],
    }
