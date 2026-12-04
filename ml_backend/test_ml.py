"""Unit tests for shared feature extraction and saved-model inference."""

from __future__ import annotations

import unittest
from pathlib import Path

from ml_backend.features import feature_frame
from ml_backend.inference import predict_records


class FeatureAndInferenceTests(unittest.TestCase):
    def test_duplicate_counts_are_repeatable(self) -> None:
        records = [
            {"rawLine": "2026-01-02T03:04:05Z [INFO] api: request 12 complete"},
            {"rawLine": "2026-01-02T03:04:06Z [INFO] api: request 13 complete"},
        ]
        features = feature_frame(records)
        self.assertEqual(features["repeated_signature_count"].tolist(), [2, 2])
        self.assertEqual(features.loc[0, "text"], features.loc[1, "text"])

    def test_inference_uses_the_persisted_model_for_each_record(self) -> None:
        root = Path(__file__).resolve().parent.parent
        artifact = root / "ml_backend" / "artifacts" / "log_tracer_models.joblib"
        if not artifact.is_file():
            self.skipTest("Train the local model artifact before running the inference test.")
        records = [
            {"rawLine": "2026-01-02T03:04:05Z [INFO] api-server: request complete"},
            {"rawLine": "2026-01-02T03:04:06Z [ERROR] payment-worker: connection refused after retry"},
        ]
        result = predict_records(records, str(artifact))
        self.assertEqual(len(result["predictions"]), 2)
        self.assertTrue(all(0 <= item["anomalyScore"] <= 1 for item in result["predictions"]))
        self.assertTrue(all("clusterId" in item for item in result["predictions"]))
        self.assertEqual(sum(item["recordCount"] for item in result["clusterSummary"]), 2)
        self.assertIn("trainingEvaluation", result["model"])

    def test_missing_model_file_fails_clearly(self) -> None:
        root = Path(__file__).resolve().parent / "test-results" / "missing.joblib"
        self.assertFalse(root.exists())
        with self.assertRaisesRegex(FileNotFoundError, "saved Log Tracer model is unavailable"):
            predict_records([{"rawLine": "INFO api: ready"}], str(root))


if __name__ == "__main__":
    unittest.main()
