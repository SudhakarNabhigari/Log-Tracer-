import type {
  AnalysisHistoryItem,
  CompleteAnalysisResult,
  JobProgressState,
  PipelineModuleReport,
} from '../types/logTracer';

async function parseJsonOrThrow<T>(res: Response, contextLabel: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();

  if (!res.ok) {
    try {
      const errBody = JSON.parse(text) as { error?: string };
      if (errBody?.error) {
        throw new Error(errBody.error);
      }
    } catch (e) {
      if (e instanceof Error && e.message && !e.message.startsWith('Unexpected token')) {
        throw e;
      }
    }
    throw new Error(`${contextLabel} (HTTP ${res.status}).`);
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    const trimmed = text.trim().slice(0, 120).toLowerCase();
    if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || contentType.includes('text/html')) {
      throw new Error(
        `${contextLabel}: received HTML instead of JSON from the backend API (HTTP ${res.status}). Verify the Express API server is active.`
      );
    }
    throw new Error(`${contextLabel}: server returned malformed JSON (HTTP ${res.status}).`);
  }
}

export async function fetchPipelineModules(): Promise<{
  modules: PipelineModuleReport[];
  activeJob: {
    jobId: string;
    fileName: string;
    stage: string;
    progressPercent: number;
  } | null;
}> {
  const res = await fetch('/api/pipeline/modules', {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow(res, 'Failed to load pipeline module status');
}

export interface ModelPerformanceSummary {
  status: string;
  version: string;
  trainedAt: string;
  dataset: { name: string; records: number; labels: string };
  trainingMetrics: {
    evaluationType: string;
    datasetRecords: number;
    trainRecords: number;
    validationRecords: number;
    holdoutRecords: number;
    trainingSeconds: number;
    isolationForest: { holdoutFlaggedCount: number; holdoutFlaggedFraction: number; contaminationAssumption: number };
    kMeans: { clusters: number; validationSilhouette: number | null; holdoutSilhouette: number | null };
    labelAvailability: string;
  };
  supervisedEvaluation: null | {
    evaluationMethod: string;
    sampleCount: number;
    classLabels: string[];
    models: Array<{
      name: string;
      accuracy: number;
      precisionWeighted: number;
      recallWeighted: number;
      f1Weighted: number;
      rocAuc: number | null;
      crossValidationF1WeightedMean: number | null;
      crossValidationF1WeightedStd: number | null;
      trainingSeconds: number;
    }>;
  };
}

export async function fetchModelPerformance(): Promise<ModelPerformanceSummary> {
  const res = await fetch('/api/model-performance', {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow<ModelPerformanceSummary>(res, 'Failed to load model evaluation');
}

export async function retrainModels(): Promise<ModelPerformanceSummary> {
  const res = await fetch('/api/models/train', {
    method: 'POST',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  await parseJsonOrThrow<unknown>(res, 'Failed to train models');
  return fetchModelPerformance();
}

export async function fetchHistory(): Promise<AnalysisHistoryItem[]> {
  const res = await fetch('/api/analyses', {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  const data = await parseJsonOrThrow<{ analyses: AnalysisHistoryItem[] }>(
    res,
    'Failed to load analysis history'
  );
  return data.analyses;
}

export async function fetchAnalysisById(analysisId: string): Promise<CompleteAnalysisResult> {
  const res = await fetch(`/api/analysis/${encodeURIComponent(analysisId)}`, {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow<CompleteAnalysisResult>(res, 'Failed to load analysis details');
}

export async function deleteAnalysis(analysisId: string): Promise<void> {
  const res = await fetch(`/api/analysis/${encodeURIComponent(analysisId)}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  await parseJsonOrThrow<{ deleted: boolean }>(res, 'Failed to delete analysis');
}

export async function rerunAnalysis(analysisId: string): Promise<CompleteAnalysisResult> {
  const res = await fetch(`/api/analysis/${encodeURIComponent(analysisId)}/rerun`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow<CompleteAnalysisResult>(res, 'Failed to re-run analysis');
}

interface UploadAttemptResult {
  jobId: string;
  analysisId: string;
}

function isWarmupOrHtmlResponse(contentType: string, bodyText: string): boolean {
  const ct = contentType.toLowerCase();
  const sample = bodyText.trim().slice(0, 300).toLowerCase();
  return (
    ct.includes('text/html') ||
    sample.startsWith('<!doctype') ||
    sample.startsWith('<html')
  );
}

function sendAnalyzeUploadOnce(
  file: File,
  onUploadProgress: (percent: number) => void
): Promise<UploadAttemptResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/analyze?async=true');
    xhr.withCredentials = true;
    xhr.timeout = 120_000;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.round((event.loaded / event.total) * 100);
        onUploadProgress(pct);
      }
    };

    xhr.onload = () => {
      const contentType = xhr.getResponseHeader('content-type') || '';
      const rawText = xhr.responseText || '';

      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(rawText) as Partial<UploadAttemptResult>;
          if (parsed && typeof parsed.jobId === 'string' && typeof parsed.analysisId === 'string') {
            resolve({ jobId: parsed.jobId, analysisId: parsed.analysisId });
            return;
          }
          reject(
            new Error(
              `Analysis server returned unexpected JSON structure (HTTP ${xhr.status}).`
            )
          );
          return;
        } catch {
          if (isWarmupOrHtmlResponse(contentType, rawText)) {
            const warmupErr = new Error(
              `Analysis endpoint returned an HTML page instead of JSON (HTTP ${xhr.status}).`
            );
            (warmupErr as Error & { isHtmlResponse?: boolean }).isHtmlResponse = true;
            reject(warmupErr);
            return;
          }
          reject(
            new Error(
              `Unexpected non-JSON response from /api/analyze (HTTP ${xhr.status}, ${contentType || 'unknown type'}).`
            )
          );
          return;
        }
      }

      if (xhr.status === 502 || xhr.status === 503 || xhr.status === 504) {
        const gatewayErr = new Error(
          `Analysis backend is temporarily unavailable (HTTP ${xhr.status}).`
        );
        (gatewayErr as Error & { isTransientGateway?: boolean }).isTransientGateway = true;
        reject(gatewayErr);
        return;
      }

      try {
        const err = JSON.parse(rawText) as { error?: string };
        reject(new Error(err.error || `Upload failed (HTTP ${xhr.status}).`));
      } catch {
        reject(new Error(`Upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading file to the analysis server.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Upload timed out while waiting for the analysis server.'));
    };

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

async function checkBackendHealthDiagnostic(): Promise<string | null> {
  try {
    const res = await fetch('/api/health', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) {
      return `Backend health check returned HTTP ${res.status} (${ct || 'unknown content-type'}).`;
    }
    return null;
  } catch {
    return 'Backend server at /api/health is unreachable.';
  }
}

export async function uploadAndAnalyzeWithProgress(
  file: File,
  onUploadProgress: (percent: number) => void,
  onStageProgress: (job: JobProgressState) => void
): Promise<CompleteAnalysisResult> {
  let jobMeta: UploadAttemptResult | null = null;
  const MAX_RETRIES = 2;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      jobMeta = await sendAnalyzeUploadOnce(file, onUploadProgress);
      break;
    } catch (err: unknown) {
      const tagged = err as Error & { isHtmlResponse?: boolean; isTransientGateway?: boolean };
      const shouldRetry =
        attempt < MAX_RETRIES && (tagged?.isHtmlResponse || tagged?.isTransientGateway);

      if (shouldRetry) {
        onStageProgress({
          jobId: 'retrying',
          analysisId: '',
          fileName: file.name,
          stage: 'uploading',
          progressPercent: 0,
          message: 'Server is warming up, retrying log upload...',
          updatedAt: new Date().toISOString(),
        });
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }

      if (tagged?.isHtmlResponse) {
        const healthDiag = await checkBackendHealthDiagnostic();
        throw new Error(
          healthDiag
            ? `Analysis request received HTML instead of JSON. ${healthDiag} Please ensure the full-stack server is running.`
            : 'Analysis upload received an HTML response instead of JSON from /api/analyze. Please refresh the page and retry.'
        );
      }

      throw err;
    }
  }

  if (!jobMeta) {
    throw new Error('Failed to start log analysis job.');
  }

  // Poll real backend processing stages until completed or failed
  let transientPollErrors = 0;
  while (true) {
    try {
      const jobRes = await fetch(`/api/jobs/${encodeURIComponent(jobMeta.jobId)}`, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      });

      if (jobRes.status === 502 || jobRes.status === 503 || jobRes.status === 504) {
        transientPollErrors += 1;
        if (transientPollErrors <= 3) {
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
      }

      const job = await parseJsonOrThrow<JobProgressState>(
        jobRes,
        'Lost tracking connection for active analysis job'
      );
      transientPollErrors = 0;
      onStageProgress(job);

      if (job.stage === 'completed') {
        return fetchAnalysisById(job.analysisId);
      }
      if (job.stage === 'failed') {
        throw new Error(job.errorMessage || job.message || 'Log analysis failed.');
      }
    } catch (pollErr: unknown) {
      transientPollErrors += 1;
      if (
        pollErr instanceof Error &&
        (pollErr.message.includes('failed') || pollErr.message.includes('Lost tracking')) &&
        transientPollErrors > 3
      ) {
        throw pollErr;
      }
      if (transientPollErrors > 3) {
        throw pollErr;
      }
    }

    await new Promise((r) => setTimeout(r, 220));
  }
}

export function getExportUrl(analysisId: string, format: 'pdf' | 'csv' | 'json'): string {
  return `/api/analysis/${encodeURIComponent(analysisId)}/export?format=${format}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimestampDisplay(iso: string | null | undefined): string {
  if (!iso) return 'Not present';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}
