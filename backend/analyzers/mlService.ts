import type { ClassifiedLogRecord } from '../types.ts';

export interface MlRecordPrediction {
  index: number;
  anomalyScore: number;
  isAnomaly: boolean;
  rawAnomalyScore: number;
  clusterId: number;
  clusterSize: number;
  supervisedCategory?: string;
  supervisedConfidence?: number;
}

export interface MlInferenceResult {
  model: {
    name: string;
    version: string;
    artifactSha256: string | null;
    evaluationType: string;
    threshold: number;
    trainingEvaluation: {
      datasetRecords: number;
      validationRecords: number;
      holdoutRecords: number;
      holdoutFlaggedCount: number;
      holdoutFlaggedFraction: number;
      kMeansHoldoutSilhouette: number | null;
      kMeansValidationSilhouette: number | null;
      trainingSeconds: number;
      labelAvailability: string;
      featureGroups: string[];
    };
  };
  predictions: MlRecordPrediction[];
  clusterSummary: Array<{ clusterId: number; recordCount: number }>;
}

const ML_SERVICE_URL = process.env.LOG_TRACER_ML_URL || `http://127.0.0.1:${process.env.LOG_TRACER_ML_PORT || 8001}`;

async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${ML_SERVICE_URL}${path}`, {
      ...init,
      signal: init?.signal || AbortSignal.timeout(120_000),
      headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
    });
  } catch {
    throw new Error('The local ML service is unavailable. Start the app with the documented Python dependencies installed.');
  }
  const body = await response.json().catch(() => ({})) as { detail?: string; error?: string } & T;
  if (!response.ok) {
    throw new Error(body.detail || body.error || `ML service request failed (HTTP ${response.status}).`);
  }
  return body;
}

export function predictWithSavedModels(records: ClassifiedLogRecord[]): Promise<MlInferenceResult> {
  return getJson<MlInferenceResult>('/predict', {
    method: 'POST',
    body: JSON.stringify({ records: records.map((record) => ({
      rawLine: record.rawLine,
      message: record.message,
      normalizedSignature: record.normalizedSignature,
      component: record.component,
      levelRaw: record.levelRaw,
      timestampIso: record.timestampIso,
      lineNumber: record.lineNumber,
    })) }),
  });
}

export function fetchMlModels(): Promise<unknown> {
  return getJson('/models');
}

export function fetchMlPerformance(): Promise<unknown> {
  return getJson('/model-performance');
}

export function trainMlModels(): Promise<unknown> {
  return getJson('/train', { method: 'POST', body: '{}' });
}
