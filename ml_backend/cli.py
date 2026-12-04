"""JSON-lines process interface used by the Express application."""

from __future__ import annotations

import argparse
import json
import os
import sys

from .inference import predict_records
from .training import train_model


def main() -> int:
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    parser = argparse.ArgumentParser()
    subparsers = parser.add_subparsers(dest="command", required=True)
    train = subparsers.add_parser("train")
    train.add_argument("--dataset", default=os.path.join(root, "data", "development", "OpenStack_2k.log"))
    train.add_argument("--artifact", default=os.path.join(root, "ml_backend", "artifacts", "log_tracer_models.joblib"))
    train.add_argument("--labeled-csv")
    predict = subparsers.add_parser("predict")
    predict.add_argument("--artifact", default=os.path.join(root, "ml_backend", "artifacts", "log_tracer_models.joblib"))
    args = parser.parse_args()
    try:
        if args.command == "train":
            result = train_model(args.dataset, args.artifact, args.labeled_csv)
        else:
            payload = json.load(sys.stdin)
            result = predict_records(payload.get("records", []), args.artifact)
        print(json.dumps(result, separators=(",", ":")))
        return 0
    except Exception as exc:  # noqa: BLE001 - convert service errors to a safe JSON response
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
