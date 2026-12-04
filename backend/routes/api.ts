import express from 'express';
import multer from 'multer';
import {
  deleteAnalysisById,
  getAnalysisById,
  getAnalysisSourcePayload,
  listAnalyses,
} from '../db/database.ts';
import { FileExtractionError, detectSupportedFileType } from '../parsers/fileExtractor.ts';
import {
  createJobRecord,
  getActiveRunningJob,
  getImplementedPipelineModules,
  getJobProgress,
  runAnalysisPipeline,
} from '../analyzers/pipeline.ts';
import {
  generateCsvReport,
  generateJsonReport,
  generatePdfReportBuffer,
} from '../services/exportService.ts';
import { fetchMlModels, fetchMlPerformance, trainMlModels } from '../analyzers/mlService.ts';

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 1,
  },
});

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'log-tracer-api',
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/models', async (_req, res) => {
    try {
      res.json(await fetchMlModels());
    } catch (err) {
      res.status(503).json({ error: err instanceof Error ? err.message : 'ML model status unavailable.' });
    }
  });

  router.get('/model-performance', async (_req, res) => {
    try {
      res.json(await fetchMlPerformance());
    } catch (err) {
      res.status(503).json({ error: err instanceof Error ? err.message : 'Model evaluation unavailable.' });
    }
  });

  router.post('/models/train', async (_req, res) => {
    try {
      res.json(await trainMlModels());
    } catch (err) {
      res.status(422).json({ error: err instanceof Error ? err.message : 'Model training failed.' });
    }
  });

  router.get('/pipeline/modules', (_req, res) => {
    const activeJob = getActiveRunningJob();
    res.json({
      modules: activeJob?.modules || getImplementedPipelineModules('ACTIVE'),
      activeJob: activeJob
        ? {
            jobId: activeJob.jobId,
            fileName: activeJob.fileName,
            stage: activeJob.stage,
            progressPercent: activeJob.progressPercent,
          }
        : null,
    });
  });

  router.get('/analyses', (req, res) => {
    const limitParam = Number(req.query.limit || 50);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;
    const history = listAnalyses(limit);
    res.json({ analyses: history });
  });

  router.get('/documents', (req, res) => {
    const limitParam = Number(req.query.limit || 50);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;
    res.json({ documents: listAnalyses(limit) });
  });

  router.get('/jobs/:jobId', (req, res) => {
    const job = getJobProgress(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Analysis job not found.' });
      return;
    }
    res.json(job);
  });

  router.post(['/analyze', '/upload'], (req, res) => {
    upload.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: `File exceeds the maximum allowed size of ${MAX_FILE_BYTES / (1024 * 1024)} MB.`,
            code: 'FILE_TOO_LARGE',
          });
          return;
        }
        res.status(400).json({
          error: uploadErr instanceof Error ? uploadErr.message : 'File upload failed.',
          code: 'UPLOAD_ERROR',
        });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({
          error: 'No log file was provided. Please attach a PDF, LOG, TXT, or CSV file.',
          code: 'MISSING_FILE',
        });
        return;
      }

      if (!file.buffer || file.buffer.byteLength === 0) {
        res.status(400).json({
          error: 'The uploaded file is empty (0 bytes).',
          code: 'EMPTY_FILE',
        });
        return;
      }

      try {
        detectSupportedFileType(file.originalname, file.mimetype);
      } catch (err: unknown) {
        if (err instanceof FileExtractionError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(400).json({ error: 'Unsupported file type.' });
        return;
      }

      const isAsync = req.query.async === 'true';

      if (isAsync) {
        const { jobId, analysisId } = createJobRecord(file.originalname);
        res.status(202).json({
          jobId,
          analysisId,
          fileName: file.originalname,
          status: 'processing',
        });

        // Execute asynchronously so polling observes real stage progression
        void runAnalysisPipeline({
          buffer: file.buffer,
          fileName: file.originalname,
          mimeType: file.mimetype,
          jobId,
          analysisId,
        }).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Unknown pipeline error';
          console.error(`[Log Tracer] Async analysis failed for "${file.originalname}": ${msg}`);
        });
        return;
      }

      try {
        const result = await runAnalysisPipeline({
          buffer: file.buffer,
          fileName: file.originalname,
          mimeType: file.mimetype,
        });
        res.json(result);
      } catch (err: unknown) {
        if (err instanceof FileExtractionError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to analyze log file.';
        res.status(422).json({ error: msg, code: 'ANALYSIS_FAILED' });
      }
    });
  });

  router.get('/analysis/:analysisId', (req, res) => {
    const analysis = getAnalysisById(req.params.analysisId);
    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }
    res.json(analysis);
  });

  router.get('/documents/:analysisId', (req, res) => {
    const analysis = getAnalysisById(req.params.analysisId);
    if (!analysis) {
      res.status(404).json({ error: 'Document analysis not found.' });
      return;
    }
    res.json(analysis);
  });

  router.get('/reports/:analysisId', async (req, res) => {
    const analysis = getAnalysisById(req.params.analysisId);
    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }
    try {
      const pdfBuffer = await generatePdfReportBuffer(analysis);
      const safeBase = analysis.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/\.[^.]+$/, '');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeBase || 'log_tracer'}_report.pdf"`);
      res.send(pdfBuffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate PDF report.' });
    }
  });

  router.get('/analysis/:analysisId/errors', (req, res) => {
    const analysis = getAnalysisById(req.params.analysisId);
    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }

    const search = String(req.query.search || '').trim().toLowerCase();
    const severity = String(req.query.severity || '').trim();
    const category = String(req.query.category || '').trim();

    let groups = analysis.errorGroups.filter((g) => g.kind === 'error');
    if (search) {
      groups = groups.filter(
        (g) =>
          g.representativeMessage.toLowerCase().includes(search) ||
          g.primaryComponent.toLowerCase().includes(search) ||
          g.category.toLowerCase().includes(search) ||
          g.errorId.toLowerCase().includes(search)
      );
    }
    if (severity && severity !== 'All') {
      groups = groups.filter((g) => g.severity === severity);
    }
    if (category && category !== 'All') {
      groups = groups.filter((g) => g.category === category);
    }

    res.json({
      analysisId: analysis.analysisId,
      totalGroups: groups.length,
      errors: groups,
      warningGroups: analysis.warningGroups || [],
    });
  });

  router.get('/analysis/:analysisId/incidents', (req, res) => {
    const analysis = getAnalysisById(req.params.analysisId);
    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }
    res.json({
      analysisId: analysis.analysisId,
      incidents: analysis.incidents,
      anomalies: analysis.anomalies,
    });
  });

  router.get('/analysis/:analysisId/summary', (req, res) => {
    const analysis = getAnalysisById(req.params.analysisId);
    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }
    res.json({
      analysisId: analysis.analysisId,
      fileName: analysis.fileName,
      analyzedAt: analysis.analyzedAt,
      summaryText: analysis.summaryText,
      stats: analysis.stats,
      rootCauseHypotheses: analysis.rootCauseHypotheses,
    });
  });

  router.get('/analysis/:analysisId/export', async (req, res) => {
    const analysis = getAnalysisById(req.params.analysisId);
    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }

    const format = String(req.query.format || 'json').toLowerCase();
    const safeBase = analysis.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/\.[^.]+$/, '');

    try {
      if (format === 'csv') {
        const csv = generateCsvReport(analysis);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${safeBase || 'log_tracer'}_errors.csv"`
        );
        res.send(csv);
        return;
      }

      if (format === 'pdf') {
        const pdfBuffer = await generatePdfReportBuffer(analysis);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${safeBase || 'log_tracer'}_report.pdf"`
        );
        res.send(pdfBuffer);
        return;
      }

      if (format === 'json') {
        const json = generateJsonReport(analysis);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${safeBase || 'log_tracer'}_analysis.json"`
        );
        res.send(json);
        return;
      }

      res.status(400).json({ error: 'Unsupported export format. Use pdf, csv, or json.' });
    } catch {
      res.status(500).json({ error: 'Failed to generate export file.' });
    }
  });

  router.post(['/analysis/:analysisId/rerun', '/analyze/:analysisId'], async (req, res) => {
    const source = getAnalysisSourcePayload(req.params.analysisId);
    if (!source) {
      res.status(404).json({
        error: 'Original source file payload is not available for re-running this analysis.',
      });
      return;
    }

    try {
      const updated = await runAnalysisPipeline({
        buffer: source.buffer,
        fileName: source.fileName,
        analysisId: req.params.analysisId,
      });
      res.json(updated);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to re-run analysis.';
      res.status(422).json({ error: msg });
    }
  });

  router.delete('/analysis/:analysisId', (req, res) => {
    const deleted = deleteAnalysisById(req.params.analysisId);
    if (!deleted) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }
    res.json({ deleted: true, analysisId: req.params.analysisId });
  });

  return router;
}
