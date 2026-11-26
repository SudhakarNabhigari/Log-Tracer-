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
  rerunAnalysis,
} from './services/api';
import type { AnalysisHistoryItem, CompleteAnalysisResult } from './types/logTracer';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('landing');
  const [history, setHistory] = useState<AnalysisHistoryItem[]>([]);
  const [activeAnalysis, setActiveAnalysis] = useState<CompleteAnalysisResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshHistory = useCallback(async (selectLatestIfEmpty = false) => {
    setLoading(true);
    setLoadError(null);
    try {
      const items = await fetchHistory();
      setHistory(items);
      if (selectLatestIfEmpty && items.length > 0) {
        const latest = await fetchAnalysisById(items[0].analysisId);
        setActiveAnalysis(latest);
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHistory(true);
  }, [refreshHistory]);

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
    await refreshHistory(false);
  };

  const handleRerunAnalysis = async (analysisId: string) => {
    const updated = await rerunAnalysis(analysisId);
    setActiveAnalysis(updated);
    await refreshHistory(false);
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
          loading={loading}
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
          loading={loading}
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
