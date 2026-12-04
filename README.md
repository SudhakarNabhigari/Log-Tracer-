# Log Tracer

Log Tracer is a local full-stack log analysis application. A React dashboard sends PDF, LOG, TXT, or CSV files to an Express API. The API extracts and parses records, applies saved scikit-learn models for unsupervised anomaly scoring and pattern clustering, then stores traceable results in SQLite.

## Run locally

Requirements: Node.js 22.12+, Python 3.11+, and npm.

```powershell
npm install
python -m pip install -r requirements.txt
# Optional: copy .env.example to .env and adjust local ports or paths.
npm run dev
```

The Express app starts the Python ML service on `127.0.0.1:8001`. The React UI and API are available at `http://localhost:3000`. The saved model artifact is included in `ml_backend/artifacts/`; ordinary PDF uploads use it directly and do not retrain.

The app uses `data/log_tracer_app.db` as its writable database. The original `data/log_tracer.db` is preserved as a read-only source and is excluded from Git. If the app database does not exist, it starts a new one. To select another database, set `LOG_TRACER_DB_PATH`.

## Model training

The available OpenStack source log was recovered from a saved analysis payload and copied to `data/development/OpenStack_2k.log`; the original database was not modified. It matches the filename and 2,000-record shape of the public [LogHub OpenStack 2K sample](https://github.com/logpai/loghub/blob/master/OpenStack/OpenStack_2k.log). LogHub's [OpenStack dataset notes](https://github.com/logpai/loghub/blob/master/OpenStack/README.md) describe a CloudLab-generated research dataset containing normal and failure-injected abnormal logs. The development data folder is ignored by Git. The committed model artifact contains fitted estimators, vectorizer vocabulary, and dataset metadata; an audit confirmed it does not contain raw log lines or a copy of the source file. Its metadata records the source SHA-256, record count, train/validation/test split, training time, algorithm settings, and unsupervised evaluation diagnostics.

To retrain locally when that source copy is available:

```powershell
npm run train:ml
```

This fits a shared TF-IDF, categorical, and numerical feature pipeline followed by Isolation Forest anomaly scoring and K-Means clustering. Training uses a fixed random seed and grouped train/validation/test splits targeting 60/20/20 record proportions; duplicate normalized messages stay within one partition. K-Means cluster count is selected on validation silhouette and reported again on the held-out test set. Upload inference loads the persisted pipeline and model; it does not fit models per upload.

The source records have **no independent ground-truth anomaly labels**. The dashboard therefore reports the holdout anomaly score distribution and K-Means silhouette only. It does not report supervised accuracy, precision, recall, F1, ROC-AUC, or confusion matrices. The optional supervised training path accepts a locally supplied labeled CSV with `message,label` columns and compares Logistic Regression, Random Forest, Gradient Boosting, and AdaBoost using grouped holdout and cross-validation. Use it only with independently reviewed labels; no such data is included in this project.

## ML feature pipeline

The same deterministic feature builder is called for model training and inference. It derives:

- Normalized log message text with word and bigram TF-IDF.
- Component and severity categorical indicators.
- Message length, token and digit counts, and repeated-message frequency.
- Parsed timestamp hour/minute, time gaps, and timestamp presence.
- A supporting issue-keyword indicator.

PDF extraction and log field parsing are supporting data-processing steps. The anomaly model is unsupervised: its score indicates how isolated a record is from the training distribution, not whether it is a confirmed failure. K-Means clusters indicate feature-space similarity, not root cause. Existing rule-based severity and issue categorization remain labeled as such. Root-cause outputs are evidence-linked hypotheses.

## PDF/OCR behavior

Text-based PDFs are supported and retain PDF page references. Corrupt, encrypted, empty, unsupported, and scanned image-only PDFs return clear errors. OCR requires the Tesseract binary, which is not installed in the supplied runtime; the app does not invent extracted text. Export scanned logs to a searchable PDF or text format before upload.

## API

Express endpoints (all under `/api`):

- `GET /health`
- `POST /upload` (alias: `POST /analyze`; multipart field `file`; 25 MB maximum)
- `GET /documents` and `GET /documents/{id}` (aliases: `/analyses`, `/analysis/{id}`)
- `POST /analyze/{id}` (rerun an available source upload)
- `GET /models`
- `GET /model-performance`
- `POST /models/train` (retrain from the configured local development source)
- `GET /reports/{id}` (PDF; use `/analysis/{id}/export?format=csv|json` for other formats)

The Python ML service binds to loopback only and is started by Express. It exposes `/health`, `/models`, `/model-performance`, `/predict`, and `/train` to the local application.

## Tests and checks

```powershell
npm test
npm run lint
npm run build
```

The test suite uses temporary database paths and test-only fixtures. It covers text PDF extraction, scanned/corrupt/empty/unsupported files, parser and repeated-message behavior, large in-limit logs, saved-model inference, model absence, and PDF/JSON report generation. Integration upload tests should be run with `npm run dev` against a temporary `LOG_TRACER_DB_PATH`, not the preserved historical database.

## Data and security notes

- Uploads are kept in memory for analysis; the application may retain the source payload in the writable SQLite app database (up to 10 MB) to support reruns.
- The historical database, its WAL files, local development log, uploaded PDFs, trained binary artifact, and local databases are excluded from Git except for the explicitly included trained model artifact.
- Do not commit `.env` files, credentials, uploaded documents, or private data. Uploaded log content is treated as untrusted text and is never executed.
- No deployment or publishing configuration is included.

## Current limitations

- No independent labeled dataset is available, so supervised model comparison is not presented as a measured project result.
- OCR is unavailable until Tesseract is installed and configured.
- Unsupervised anomaly scores can generate false positives and require operator review.
- Feature importance and causal claims are not produced by the current unsupervised models.
