"""Train and evaluate the persisted unsupervised and optional supervised models."""

from __future__ import annotations

import hashlib
import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.cluster import KMeans
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import IsolationForest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import classification_report, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score, silhouette_score
from sklearn.model_selection import GroupShuffleSplit, StratifiedGroupKFold, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import AdaBoostClassifier, GradientBoostingClassifier, RandomForestClassifier

from .features import feature_frame, read_log_records

MODEL_VERSION = "log-tracer-unsupervised-1.0.0"
TEXT_COLUMNS = ["text"]
CATEGORICAL_COLUMNS = ["component", "severity"]
NUMERIC_COLUMNS = ["hour", "minute", "message_length", "token_count", "digit_count", "has_timestamp", "is_issue", "time_delta_seconds", "repeated_signature_count"]


def _feature_pipeline() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("text", TfidfVectorizer(ngram_range=(1, 2), max_features=5_000, min_df=2, sublinear_tf=True), "text"),
            ("categorical", OneHotEncoder(handle_unknown="ignore", min_frequency=2), CATEGORICAL_COLUMNS),
            ("numeric", StandardScaler(), NUMERIC_COLUMNS),
        ],
        remainder="drop",
        sparse_threshold=0.8,
    )


def _closest_group_split(frame: Any, groups: list[str], test_size: float, random_state: int) -> tuple[np.ndarray, np.ndarray]:
    """Choose a deterministic grouped split whose record counts best match the target fraction."""
    splitter = GroupShuffleSplit(n_splits=500, test_size=test_size, random_state=random_state)
    candidates = splitter.split(frame, groups=groups)
    return min(candidates, key=lambda pair: abs(len(pair[1]) / len(frame) - test_size))


def _supervised_evaluation(records: list[dict[str, Any]], labels: list[str], groups: list[str]) -> dict[str, Any]:
    """Evaluate optional human-supplied labels without allowing identical signatures to leak."""
    if len(set(labels)) < 2 or min(np.unique(labels, return_counts=True)[1]) < 2:
        raise ValueError("Supervised evaluation needs at least two classes with at least two examples each.")
    x = feature_frame(records)
    y = np.asarray(labels)
    group_array = np.asarray(groups)
    class_group_counts = [len(set(group_array[y == label])) for label in np.unique(y)]
    split_count = min(5, min(class_group_counts))
    if split_count < 2:
        raise ValueError("Each supervised class needs at least two distinct normalized message groups for a leakage-safe split.")
    stratified_groups = StratifiedGroupKFold(n_splits=split_count, shuffle=True, random_state=42)
    candidates = list(stratified_groups.split(x, y, group_array))
    train_idx, test_idx = min(
        candidates,
        key=lambda pair: abs(len(pair[1]) / len(y) - 0.2)
        + 1.5 * sum(abs(float(np.mean(y[pair[1]] == label)) - float(np.mean(y == label))) for label in np.unique(y)),
    )
    models = {
        "Logistic Regression": LogisticRegression(max_iter=1_000, class_weight="balanced", random_state=42),
        "Random Forest": RandomForestClassifier(n_estimators=250, min_samples_leaf=2, class_weight="balanced", random_state=42, n_jobs=-1),
        "Gradient Boosting": GradientBoostingClassifier(random_state=42),
        "AdaBoost": AdaBoostClassifier(n_estimators=100, random_state=42),
    }
    results: list[dict[str, Any]] = []
    for name, estimator in models.items():
        model = Pipeline([("features", _feature_pipeline()), ("classifier", estimator)])
        started = time.perf_counter()
        model.fit(x.iloc[train_idx], y[train_idx])
        training_seconds = time.perf_counter() - started
        prediction = model.predict(x.iloc[test_idx])
        roc_auc: float | None = None
        if hasattr(model, "predict_proba"):
            try:
                probabilities = model.predict_proba(x.iloc[test_idx])
                roc_auc = float(
                    roc_auc_score(y[test_idx], probabilities[:, 1], labels=sorted(set(labels)))
                    if len(set(labels)) == 2
                    else roc_auc_score(y[test_idx], probabilities, labels=model.classes_, multi_class="ovr", average="weighted")
                )
            except ValueError:
                roc_auc = None
        cv_results: list[float] = []
        min_count = int(np.unique(y[train_idx], return_counts=True)[1].min())
        n_splits = min(5, min_count)
        if n_splits >= 2:
            cv = StratifiedGroupKFold(n_splits=n_splits, shuffle=True, random_state=42)
            cv_results = cross_val_score(model, x.iloc[train_idx], y[train_idx], groups=np.asarray(groups)[train_idx], cv=cv, scoring="f1_weighted", n_jobs=1).tolist()
        result = {
            "name": name,
            "accuracy": float(np.mean(prediction == y[test_idx])),
            "precisionWeighted": float(precision_score(y[test_idx], prediction, average="weighted", zero_division=0)),
            "recallWeighted": float(recall_score(y[test_idx], prediction, average="weighted", zero_division=0)),
            "f1Weighted": float(f1_score(y[test_idx], prediction, average="weighted", zero_division=0)),
            "rocAuc": roc_auc,
            "crossValidationF1WeightedMean": float(np.mean(cv_results)) if cv_results else None,
            "crossValidationF1WeightedStd": float(np.std(cv_results)) if cv_results else None,
            "trainingSeconds": round(training_seconds, 6),
            "testSamples": int(len(test_idx)),
            "confusionMatrix": confusion_matrix(y[test_idx], prediction, labels=sorted(set(labels))).tolist(),
            "classLabels": sorted(set(labels)),
            "classificationReport": classification_report(y[test_idx], prediction, output_dict=True, zero_division=0),
        }
        results.append(result)
    results.sort(key=lambda item: item["f1Weighted"], reverse=True)
    best_name = results[0]["name"]
    best = Pipeline([("features", _feature_pipeline()), ("classifier", models[best_name])])
    best.fit(x, y)
    return {"evaluationMethod": "stratified grouped held-out split and grouped stratified cross-validation", "grouping": "duplicate normalized log signatures remain within one split", "sampleCount": len(labels), "classLabels": sorted(set(labels)), "models": results, "selectedModel": best_name}, {"supervised_model": best, "supervised_name": best_name}


def train_model(dataset_path: str, artifact_path: str, labeled_csv: str | None = None) -> dict[str, Any]:
    source = Path(dataset_path)
    if not source.is_file():
        raise FileNotFoundError(f"Training source not found: {source}")
    raw = source.read_bytes()
    records = read_log_records(str(source))
    if len(records) < 30:
        raise ValueError("At least 30 extracted records are required for meaningful grouped train/validation/test splits.")
    frame = feature_frame(records)

    # Split by normalized signature so duplicate messages cannot leak across partitions.
    signatures = frame["text"].tolist()
    trainval_idx, test_idx = _closest_group_split(frame, signatures, test_size=0.2, random_state=42)
    trainval_groups = [signatures[i] for i in trainval_idx]
    train_relative, validation_relative = _closest_group_split(
        frame.iloc[trainval_idx], trainval_groups, test_size=0.25, random_state=43
    )
    train_idx = trainval_idx[train_relative]
    validation_idx = trainval_idx[validation_relative]
    started = time.perf_counter()
    feature_pipeline = _feature_pipeline()
    x_train = feature_pipeline.fit_transform(frame.iloc[train_idx])
    x_validation = feature_pipeline.transform(frame.iloc[validation_idx])
    x_test = feature_pipeline.transform(frame.iloc[test_idx])
    # Keep worker count at one for restricted Windows environments and reproducibility.
    isolation = IsolationForest(n_estimators=300, max_samples=min(256, len(train_idx)), contamination=0.05, random_state=42, n_jobs=1)
    isolation.fit(x_train)
    eval_scores = -isolation.decision_function(x_test)
    cutoff = float(np.quantile(-isolation.decision_function(x_train), 0.95))
    eval_flags = eval_scores >= cutoff

    # Select the number of K-Means clusters on validation data, then report silhouette on test.
    candidate_silhouettes: list[tuple[int, float]] = []
    for candidate_count in range(2, min(8, len(train_idx) - 1) + 1):
        candidate = KMeans(n_clusters=candidate_count, n_init=10, random_state=42)
        candidate.fit(x_train)
        validation_labels = candidate.predict(x_validation)
        if len(set(validation_labels.tolist())) <= 1 or len(validation_idx) <= len(set(validation_labels.tolist())):
            continue
        try:
            value = float(silhouette_score(x_validation, validation_labels, sample_size=min(300, len(validation_idx)), random_state=42))
            candidate_silhouettes.append((candidate_count, value))
        except ValueError:
            continue
    cluster_count = max(candidate_silhouettes, key=lambda item: item[1])[0] if candidate_silhouettes else min(2, len(train_idx) - 1)
    validation_silhouette = next((value for count, value in candidate_silhouettes if count == cluster_count), None)
    clusterer = KMeans(n_clusters=cluster_count, n_init=10, random_state=42)
    clusterer.fit(x_train)
    cluster_labels = clusterer.predict(x_test)
    silhouette: float | None = None
    if len(set(cluster_labels.tolist())) > 1 and len(test_idx) > len(set(cluster_labels.tolist())):
        try:
            # Bound the quadratic silhouette computation for larger logs.
            silhouette = float(silhouette_score(x_test, cluster_labels, sample_size=min(300, len(test_idx)), random_state=42))
        except ValueError:
            silhouette = None
    evaluation_seconds = time.perf_counter() - started

    # Final persisted transform and estimators are fit on all available unlabeled records.
    model_fit_started = time.perf_counter()
    final_features = _feature_pipeline()
    x_all = final_features.fit_transform(frame)
    final_isolation = IsolationForest(n_estimators=300, max_samples=min(256, len(records)), contamination=0.05, random_state=42, n_jobs=1)
    final_isolation.fit(x_all)
    train_anomaly_scores = -final_isolation.decision_function(x_all)
    final_cutoff = float(np.quantile(train_anomaly_scores, 0.95))
    final_cluster_count = cluster_count
    final_clusterer = KMeans(n_clusters=final_cluster_count, n_init=10, random_state=42)
    final_clusterer.fit(x_all)
    model_fit_seconds = time.perf_counter() - model_fit_started

    training_metrics = {
        "evaluationType": "unsupervised exploratory evaluation; no ground-truth anomaly labels available",
        "datasetRecords": len(records),
        "trainRecords": len(train_idx),
        "validationRecords": len(validation_idx),
        "holdoutRecords": len(test_idx),
        "splitMethod": "Grouped train/validation/test split targeting 60/20/20 record proportions by normalized message; duplicate signatures remain within one partition",
        "partitionFractions": {
            "train": round(len(train_idx) / len(records), 4),
            "validation": round(len(validation_idx) / len(records), 4),
            "test": round(len(test_idx) / len(records), 4),
        },
        "isolationForest": {
            "algorithm": "Isolation Forest",
            "trees": 300,
            "contaminationAssumption": 0.05,
            "threshold": round(cutoff, 8),
            "holdoutFlaggedCount": int(eval_flags.sum()),
            "holdoutFlaggedFraction": round(float(eval_flags.mean()), 4),
            "interpretation": "Unsupervised score distribution only; not precision, recall, or accuracy.",
        },
        "kMeans": {
            "algorithm": "K-Means",
            "clusters": final_cluster_count,
            "validationSilhouette": round(validation_silhouette, 6) if validation_silhouette is not None else None,
            "holdoutSilhouette": round(silhouette, 6) if silhouette is not None else None,
            "selectionMethod": "Selected cluster count using validation silhouette, then reported held-out test silhouette.",
            "interpretation": "Silhouette measures geometric cluster separation only; it does not establish incident correctness.",
        },
        "trainingSeconds": round(model_fit_seconds, 6),
        "holdoutEvaluationSeconds": round(evaluation_seconds, 6),
        "featureCount": int(x_all.shape[1]),
        "trainingAnomalyScoreMin": float(np.min(train_anomaly_scores)),
        "trainingAnomalyScoreMax": float(np.max(train_anomaly_scores)),
        "featureGroups": ["TF-IDF word and bigram weights", "component and severity one-hot values", "message length, token counts, and repeated-message frequency", "timestamp and interval features", "issue-keyword indicator"],
        "labelAvailability": "No independent ground-truth labels were present; supervised model comparison is not reported.",
    }

    supervised_metrics = None
    extra_models: dict[str, Any] = {}
    if labeled_csv:
        import csv

        with open(labeled_csv, newline="", encoding="utf-8-sig") as handle:
            rows = list(csv.DictReader(handle))
        if not rows or not {"message", "label"}.issubset(rows[0].keys()):
            raise ValueError("Optional labeled CSV must contain 'message' and 'label' columns.")
        labeled_records = [{"rawLine": row["message"], "message": row["message"]} for row in rows if row.get("message") and row.get("label")]
        labels = [row["label"].strip() for row in rows if row.get("message") and row.get("label")]
        groups = [str(feature_frame([record]).iloc[0]["text"]) for record in labeled_records]
        supervised_metrics, extra_models = _supervised_evaluation(labeled_records, labels, groups)

    metadata: dict[str, Any] = {
        "status": "ready",
        "version": MODEL_VERSION,
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "dataset": {"name": source.name, "records": len(records), "sha256": hashlib.sha256(raw).hexdigest(), "labels": "unlabeled"},
        "trainingMetrics": training_metrics,
        "supervisedEvaluation": supervised_metrics,
    }
    bundle = {"metadata": metadata, "feature_pipeline": final_features, "isolation_forest": final_isolation, "isolation_threshold": final_cutoff, "training_score_min": float(np.min(train_anomaly_scores)), "training_score_max": float(np.max(train_anomaly_scores)), "kmeans": final_clusterer, **extra_models}
    target = Path(artifact_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, target, compress=3)
    metadata["artifactSha256"] = hashlib.sha256(target.read_bytes()).hexdigest()
    metadata_path = target.with_suffix(".json")
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return metadata
