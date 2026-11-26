import { useCallback, useEffect, useState } from 'react';
import { SidebarLayout, type AppRoute } from './components/SidebarLayout';
import { AnalysisResultsPage } from './pages/AnalysisResultsPage';
import { DashboardPage } from './pages/DashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { LandingPage } from './pages/LandingPage';
import { UploadPage } from './pages/UploadPage';
import {
  deleteAnalysis,
  fetchAnalysisById,
  fetchHistory,
  fetchPipelineModules,
  rerunAnalysis,
} from './services/api';
import type {
  AnalysisHistoryItem,
  CompleteAnalysisResult,
  PipelineModuleReport,
} from './types/logTracer';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('landing');
  const [history, setHistory] = useState<AnalysisHistoryItem[]>([]);
  const [activeAnalysis, setActiveAnalysis] = useState<CompleteAnalysisResult | null>(null);
  const [pipelineModules, setPipelineModules] = useState<PipelineModuleReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshWorkspace = useCallback(async (selectLatestIfEmpty = false) => {
    setLoadError(null);
    try {
      const [items, modulesData] = await Promise.all([
        fetchHistory(),
        fetchPipelineModules(),
      ]);
      setHistory(items);
      setPipelineModules(modulesData.modules);
      if (selectLatestIfEmpty && items.length > 0) {
        const latest = await fetchAnalysisById(items[0].analysisId);
        setActiveAnalysis(latest);
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void refreshWorkspace(true).finally(() => setLoading(false));
  }, [refreshWorkspace]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshWorkspace(false);
      if (activeAnalysis) {
        const refreshed = await fetchAnalysisById(activeAnalysis.analysisId);
        setActiveAnalysis(refreshed);
      } else if (history.length > 0) {
        const latest = await fetchAnalysisById(history[0].analysisId);
        setActiveAnalysis(latest);
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Failed to refresh diagnostics.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenAnalysis = async (analysisId: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchAnalysisById(analysisId);
      setActiveAnalysis(result);
      setRoute('results');
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load analysis details.');
    } finally {
      setLoading(false);
    }
  };

  const handleAnalysisComplete = async (result: CompleteAnalysisResult) => {
    setActiveAnalysis(result);
    setRoute('results');
    await refreshWorkspace(false);
  };

  const handleRerunAnalysis = async (analysisId: string) => {
    const updated = await rerunAnalysis(analysisId);
    setActiveAnalysis(updated);
    await refreshWorkspace(false);
    setRoute('results');
  };

  const handleDeleteAnalysis = async (analysisId: string) => {
    await deleteAnalysis(analysisId);
    const remaining = history.filter((h) => h.analysisId !== analysisId);
    setHistory(remaining);
    if (activeAnalysis?.analysisId === analysisId) {
      if (remaining.length > 0) {
        const next = await fetchAnalysisById(remaining[0].analysisId);
        setActiveAnalysis(next);
      } else {
        setActiveAnalysis(null);
        if (route === 'results') {
          setRoute('dashboard');
        }
      }
    }
  };

  if (route === 'landing') {
    return <LandingPage onNavigate={setRoute} hasHistory={history.length > 0} />;
  }

  const breadcrumbMap: Record<Exclude<AppRoute, 'landing'>, string> = {
    dashboard: 'Dashboard',
    upload: 'Upload Logs',
    results: activeAnalysis ? `Results · ${activeAnalysis.fileName}` : 'Analysis Results',
    history: 'Analysis History',
  };

  return (
    <SidebarLayout
      activeRoute={route}
      onNavigate={setRoute}
      breadcrumb={breadcrumbMap[route]}
      hasActiveAnalysis={activeAnalysis !== null}
    >
      {loadError && (
        <div
          role="alert"
          className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
        >
          {loadError}
        </div>
      )}

      {route === 'dashboard' && (
        <DashboardPage
          history={history}
          activeAnalysis={activeAnalysis}
          pipelineModules={pipelineModules}
          loading={loading}
          refreshing={refreshing}
          onRefresh={handleManualRefresh}
          onNavigate={setRoute}
          onSelectAnalysis={handleOpenAnalysis}
        />
      )}

      {route === 'upload' && (
        <UploadPage onAnalysisComplete={handleAnalysisComplete} />
      )}

      {route === 'results' && activeAnalysis && (
        <AnalysisResultsPage analysis={activeAnalysis} />
      )}

      {route === 'results' && !activeAnalysis && (
        <DashboardPage
          history={history}
          activeAnalysis={null}
          pipelineModules={pipelineModules}
          loading={loading}
          refreshing={refreshing}
          onRefresh={handleManualRefresh}
          onNavigate={setRoute}
          onSelectAnalysis={handleOpenAnalysis}
        />
      )}

      {route === 'history' && (
        <HistoryPage
          history={history}
          loading={loading}
          onOpenAnalysis={handleOpenAnalysis}
          onRerunAnalysis={handleRerunAnalysis}
          onDeleteAnalysis={handleDeleteAnalysis}
          onNavigate={setRoute}
        />
      )}
    </SidebarLayout>
  );
}
