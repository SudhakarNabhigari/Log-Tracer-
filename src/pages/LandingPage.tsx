import {
  Activity,
  ArrowRight,
  FileText,
  GitMerge,
  Layers,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import type { AppRoute } from '../components/SidebarLayout';

interface LandingPageProps {
  onNavigate: (route: AppRoute) => void;
  hasHistory: boolean;
}

const HERO_IMAGE_PATH = '/src/assets/images/hero_server_infrastructure_1795715297472.jpg';

export function LandingPage({ onNavigate, hasHistory }: LandingPageProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones (Wordmark — 4 Nav Links — 1 Primary Action) */}
      <header className="sticky top-0 z-40 bg-[#0B1120]/95 backdrop-blur border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#home"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            LOG TRACER
          </a>

          <nav
            className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-300"
            aria-label="Primary Navigation"
          >
            <a
              href="#home"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Home
            </a>
            <a
              href="#features"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#about"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onNavigate(hasHistory ? 'dashboard' : 'upload')}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            Get Started
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section id="home" className="bg-[#0B1120] text-slate-100 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-sky-400 mb-4">
              Server Log Error Detection &amp; Root-Cause Summarizer
            </p>
            <h1
              className="font-display font-bold tracking-tight text-white leading-[1.12] max-w-2xl"
              style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.35rem)', textWrap: 'balance' }}
            >
              Understand Your Server Logs. Detect Problems Faster.
            </h1>
            <p className="mt-6 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              Upload your server logs and instantly discover errors, warnings, unusual patterns,
              affected components, and possible root causes.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <span>Analyze Your Logs</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <a
                href="#features"
                className="inline-flex items-center px-6 py-3 border border-slate-700 hover:border-slate-500 text-slate-200 hover:text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Explore Features
              </a>
            </div>

            <div className="mt-10 pt-6 border-t border-slate-800/90 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
              <span>Supported formats: PDF, LOG, TXT, CSV</span>
              <span aria-hidden="true">·</span>
              <span>TF-IDF Similarity Grouping</span>
              <span aria-hidden="true">·</span>
              <span>Isolation Forest Anomaly Scan</span>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="w-full min-h-[280px] rounded-xl overflow-hidden border border-slate-800 bg-slate-900 relative">
              {!imgError ? (
                <img
                  src={HERO_IMAGE_PATH}
                  alt="Enterprise server infrastructure racks inside a modern data center"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover lg:h-full"
                />
              ) : (
                <div className="w-full h-full min-h-[300px] bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex flex-col items-center justify-center p-8 text-center">
                  <Activity className="w-10 h-10 text-sky-400 mb-3" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-200">
                    Log Tracer Analysis Workspace
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Structured &amp; unstructured server log inspection
                  </p>
                </div>
              )}
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/75 via-transparent to-transparent pointer-events-none"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Features Section — Asymmetric Bento Layout */}
      <section id="features" className="py-20 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Built for Real Log Diagnostics Without Manual Line-by-Line Reading
            </h2>
            <p className="mt-3 text-base text-slate-600 leading-relaxed">
              Every diagnostic number, cluster, and hypothesis is computed directly from the uploaded
              log lines—with clickable line and PDF page citations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-lg p-7">
              <FileText className="w-6 h-6 text-blue-600 mb-4" aria-hidden="true" />
              <h3 className="text-lg font-semibold text-slate-900">
                Multi-Format Log &amp; PDF Extraction
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
                Extracts server logs from multi-page PDF documents, plain LOG/TXT files, and CSV
                exports. Preserves original log lines, PDF page numbers, multiline stack traces,
                timestamps, HTTP status codes, and service identifiers.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-7">
              <GitMerge className="w-6 h-6 text-sky-600 mb-4" aria-hidden="true" />
              <h3 className="text-lg font-semibold text-slate-900">
                TF-IDF Error Clustering
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Normalizes variable IDs, IP addresses, and timestamps, then groups recurring errors
                via TF-IDF vectorization and cosine similarity without merging unrelated issues.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-7">
              <TrendingUp className="w-6 h-6 text-amber-600 mb-4" aria-hidden="true" />
              <h3 className="text-lg font-semibold text-slate-900">
                Isolation Forest Anomaly Scan
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Detects unusual log bursts, rare message structures, and component spikes using
                multi-tree Isolation Forest scoring—clearly marked as exploratory leads.
              </p>
            </div>

            <div className="md:col-span-2 bg-white border border-slate-200 rounded-lg p-7">
              <Layers className="w-6 h-6 text-blue-600 mb-4" aria-hidden="true" />
              <h3 className="text-lg font-semibold text-slate-900">
                Explainable Root-Cause Hypotheses &amp; Incident Correlation
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
                Correlates nearby events by component, timestamp proximity, and shared request IDs.
                Generates cautious, evidence-backed possible causes and recommended investigation
                steps—explicitly stating when evidence is insufficient.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="py-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              How the Analysis Pipeline Works
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Four deterministic stages from raw file upload to exportable incident diagnostics.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                01. Upload &amp; Extract
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Validates file format and extracts raw text or CSV rows while catching empty,
                corrupted, encrypted, or image-only PDFs honestly.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                02. Contextual Parsing
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Parses ISO, syslog, CLF, JSON, and unstructured formats, distinguishing explicit
                log levels from inferred severity patterns.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                03. NLP Grouping &amp; ML
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Clusters similar failures using TF-IDF cosine similarity and evaluates statistical
                outliers via Isolation Forest.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                04. Inspect &amp; Export
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Review interactive timelines, component stats, original log evidence, and download
                PDF, CSV, or JSON reports.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="py-20 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 text-sm font-medium text-blue-700 mb-3">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Evidence-First Diagnostics</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Transparent Local Analysis Without Fabricated Claims
            </h2>
            <p className="mt-4 text-base text-slate-600 leading-relaxed">
              Log Tracer relies on explainable regular-expression parsing, TF-IDF similarity, and
              Isolation Forest anomaly scoring rather than opaque black-box guesses. When a log file
              contains zero errors or lacks timestamps, Log Tracer reports that accurately instead
              of inventing incidents.
            </p>
          </div>
          <div className="lg:col-span-5 flex lg:justify-end gap-4">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Upload Log File
            </button>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="px-6 py-3 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Open Dashboard
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="mt-auto bg-white border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>LOG TRACER — Server Log Error Detection &amp; Root-Cause Summarizer</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="hover:text-slate-900 transition-colors"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="hover:text-slate-900 transition-colors"
            >
              Upload Logs
            </button>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="hover:text-slate-900 transition-colors"
            >
              History
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
