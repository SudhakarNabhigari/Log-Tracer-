import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import express from 'express';
import { getDb } from './backend/db/database.ts';
import { createApiRouter } from './backend/routes/api.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const ML_PORT = Number(process.env.LOG_TRACER_ML_PORT || 8001);
let mlProcess: ChildProcess | null = null;

async function startMlService(): Promise<void> {
  const serviceUrl = process.env.LOG_TRACER_ML_URL || `http://127.0.0.1:${ML_PORT}`;
  const parsedServiceUrl = new URL(serviceUrl);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsedServiceUrl.hostname)) {
    throw new Error('LOG_TRACER_ML_URL must point to a loopback address.');
  }
  const childMlPort = parsedServiceUrl.port ? Number(parsedServiceUrl.port) : (parsedServiceUrl.protocol === 'https:' ? 443 : 80);
  try {
    const existing = await fetch(`${serviceUrl}/health`, { signal: AbortSignal.timeout(750) });
    if (existing.ok) {
      const info = await existing.json() as { service?: string };
      if (info.service === 'log-tracer-ml') return;
      throw new Error(`Another service is already responding at ${serviceUrl}. Set LOG_TRACER_ML_URL to the Log Tracer ML service.`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Another service')) throw err;
  }

  const root = process.cwd();
  const python = process.env.PYTHON_EXECUTABLE || 'python';
  mlProcess = spawn(
    python,
    ['-m', 'uvicorn', 'ml_backend.service:app', '--host', '127.0.0.1', '--port', String(childMlPort), '--log-level', 'warning'],
    { cwd: root, env: { ...process.env, LOG_TRACER_ML_URL: serviceUrl }, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }
  );
  mlProcess.on('error', (err) => process.stderr.write(`[Log Tracer ML] Unable to start Python service: ${err.message}\n`));
  mlProcess.stderr?.on('data', (chunk: Buffer) => process.stderr.write(`[Log Tracer ML] ${chunk}`));

  const startedAt = Date.now();
  while (Date.now() - startedAt < 20_000) {
    if (mlProcess.exitCode !== null) throw new Error(`ML service exited with code ${mlProcess.exitCode}; install requirements.txt and check the Python configuration.`);
    try {
      const response = await fetch(`${serviceUrl}/health`, { signal: AbortSignal.timeout(500) });
      const health = await response.json() as { service?: string };
      if (response.ok && health.service === 'log-tracer-ml') return;
    } catch {
      // The service needs a short startup window before its loopback health endpoint responds.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  mlProcess.kill();
  throw new Error(`ML service did not become healthy at ${serviceUrl} within 20 seconds.`);
}

function stopMlService(): void {
  if (mlProcess && mlProcess.exitCode === null) mlProcess.kill();
}

process.once('SIGINT', stopMlService);
process.once('SIGTERM', stopMlService);

async function startServer() {
  getDb();
  await startMlService();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', createApiRouter());
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*path}', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  // Generic error handler preventing internal stack or filesystem leaks
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      res.status(status).json({
        error: status >= 500 ? 'Internal server error processing request.' : 'Invalid request.',
      });
    }
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Log Tracer server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  stopMlService();
  console.error('Failed to start Log Tracer server:', err);
  process.exit(1);
});
