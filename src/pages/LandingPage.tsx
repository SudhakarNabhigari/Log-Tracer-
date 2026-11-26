import {
  Activity,
  ArrowRight,
  FileText,
  GitMerge,
  Layers,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AppRoute } from '../components/SidebarLayout';

interface LandingPageProps {
  onNavigate: (route: AppRoute) => void;
  hasHistory?: boolean;
}

const HERO_ILLUSTRATION_PATH =
  '/src/assets/images/hero_log_tracer_workspace_1795723330616.jpg';

type SectionId = 'home' | 'features' | 'how-it-works' | 'about';

export function LandingPage({ onNavigate }: LandingPageProps) {
  const [imgError, setImgError] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionId>('home');

  useEffect(() => {
    const sectionIds: SectionId[] = ['home', 'features', 'how-it-works', 'about'];
    const handleScroll = () => {
      const scrollY = window.scrollY + 120;
      let current: SectionId = 'home';
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (el && el.offsetTop <= scrollY) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToSection = (id: SectionId) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const navItems: Array<{ id: SectionId; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'features', label: 'Features' },
    { id: 'how-it-works', label: 'How It Works' },
    { id: 'about', label: 'About' },
  ];

  return (
    <div className="min-h-screen bg-white text-[#10264D] flex flex-col">
      {/* Sticky Top Bar: 3 zones (Brand — 4 Nav Links — Get Started CTA) */}
      <header className="sticky top-0 z-40 bg-[#041434]/95 backdrop-blur-md border-b border-blue-900/50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('home');
            }}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1769FF] rounded-lg"
          >
            <span className="w-8 h-8 rounded-lg bg-[#1769FF] flex items-center justify-center shadow-sm shadow-[#1769FF]/40">
              <Activity className="w-4 h-4 text-white" aria-hidden="true" />
            </span>
            <span>LOG TRACER</span>
          </a>

          <nav
            className="hidden md:flex items-center gap-8 text-sm font-medium"
            aria-label="Primary Navigation"
          >
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSection(item.id);
                  }}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                    isActive ? 'text-white font-semibold' : 'text-blue-100/75 hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-[#1769FF]"
                      aria-hidden="true"
                    />
                  )}
                </a>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="px-5 py-2 bg-[#1769FF] hover:bg-[#0F56DB] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-[#1769FF]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            Get Started
          </button>
        </div>
      </header>

      {/* Section 1 — Hero */}
      <section
        id="home"
        className="relative overflow-hidden bg-gradient-to-br from-[#031230] via-[#071E4C] to-[#051538] text-white border-b border-[#112F66] scroll-mt-16"
      >
        {/* Subtle bottom-edge glowing blue wave matching screenshot */}
        <svg
          className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-28 opacity-80"
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="heroWaveGrad1" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#1769FF" stopOpacity="0.35" />
              <stop offset="50%" stopColor="#2B8BFF" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#1769FF" stopOpacity="0.35" />
            </linearGradient>
          </defs>
          <path
            d="M0,70 C280,10 580,105 920,55 C1150,20 1320,50 1440,80 L1440,120 L0,120 Z"
            fill="url(#heroWaveGrad1)"
          />
          <path
            d="M0,90 C360,35 720,115 1080,75 C1260,55 1360,75 1440,95 L1440,120 L0,120 Z"
            fill="#1769FF"
            fillOpacity="0.16"
          />
        </svg>

        <div className="relative z-10 max-w-7xl mx-auto px-6 py-16 lg:py-22 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-semibold text-[#38BDF8] mb-3.5">
              Server Log Error Detection &amp; Root-Cause Summarizer
            </p>
            <h1
              className="font-display font-bold tracking-tight text-white leading-[1.1] max-w-2xl"
              style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.35rem)', textWrap: 'balance' }}
            >
              Understand Your Server Logs. Detect Problems Faster.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-blue-100/80 leading-relaxed max-w-xl">
              Upload your server logs and instantly discover errors, warnings, unusual patterns,
              affected components, and possible root causes.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#1769FF] hover:bg-[#0F56DB] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-lg shadow-[#1769FF]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <span>Analyze Your Logs</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <a
                href="#features"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('features');
                }}
                className="inline-flex items-center px-6 py-3 border border-blue-300/30 hover:border-blue-200/60 bg-white/5 hover:bg-white/10 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Explore Features
              </a>
            </div>

            <div className="mt-9 pt-5 border-t border-white/10 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-blue-200/75">
              <span>Supported formats: PDF, LOG, TXT, CSV</span>
              <span aria-hidden="true">·</span>
              <span>TF-IDF Similarity Grouping</span>
              <span aria-hidden="true">·</span>
              <span>Isolation Forest Anomaly Scan</span>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-2xl overflow-hidden border border-[#2B7AFF]/35 bg-[#06183D] shadow-2xl shadow-[#020B1F]/70 relative aspect-[4/3]">
              {!imgError ? (
                <img
                  src={HERO_ILLUSTRATION_PATH}
                  alt="Log Tracer Analysis Workspace illustration showing analytics dashboard, server racks, and log document inspection"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[300px] bg-gradient-to-br from-[#06183D] via-[#0B2353] to-[#081A42] flex flex-col items-center justify-center p-8 text-center">
                  <Activity className="w-10 h-10 text-[#38BDF8] mb-3" aria-hidden="true" />
                  <p className="text-sm font-semibold text-white">
                    Log Tracer Analysis Workspace
                  </p>
                  <p className="text-xs text-blue-200/75 mt-1">
                    Structured &amp; unstructured server log inspection
                  </p>
                </div>
              )}
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#031230]/30 via-transparent to-transparent pointer-events-none"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Section 2 — Features */}
      <section id="features" className="py-20 bg-white border-b border-[#DCE8FA] scroll-mt-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <h2
              className="font-display text-2xl sm:text-3xl font-bold text-[#10264D] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Built for Real Log Diagnostics Without Manual Line-by-Line Reading
            </h2>
            <p className="mt-3 text-base text-slate-600 leading-relaxed">
              Every diagnostic number, cluster, and hypothesis is computed directly from the uploaded
              log lines—with clickable line and PDF page citations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#F8FBFF] border border-[#DCE8FA] rounded-2xl p-7 flex items-start gap-5 shadow-2xs">
              <div className="w-12 h-12 rounded-xl bg-[#EBF2FF] border border-[#D4E4FC] flex items-center justify-center shrink-0">
                <FileText className="w-6 h-6 text-[#1769FF]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#10264D]">
                  Multi-Format Log &amp; PDF Extraction
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Extracts server logs from multi-page PDF documents, plain LOG/TXT files, and CSV
                  exports. Preserves original log lines, PDF page numbers, multiline stack traces,
                  timestamps, HTTP status codes, and service identifiers.
                </p>
              </div>
            </div>

            <div className="bg-[#F8FBFF] border border-[#DCE8FA] rounded-2xl p-7 flex items-start gap-5 shadow-2xs">
              <div className="w-12 h-12 rounded-xl bg-[#EBF2FF] border border-[#D4E4FC] flex items-center justify-center shrink-0">
                <GitMerge className="w-6 h-6 text-[#1769FF]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#10264D]">
                  TF-IDF Error Clustering
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Normalizes variable IDs, IP addresses, and timestamps, then groups recurring errors
                  via TF-IDF vectorization and cosine similarity without merging unrelated issues.
                </p>
              </div>
            </div>

            <div className="bg-[#F8FBFF] border border-[#DCE8FA] rounded-2xl p-7 flex items-start gap-5 shadow-2xs">
              <div className="w-12 h-12 rounded-xl bg-[#FFF4E5] border border-[#FDE6BD] flex items-center justify-center shrink-0">
                <TrendingUp className="w-6 h-6 text-amber-600" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#10264D]">
                  Isolation Forest Anomaly Scan
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Detects unusual log bursts, rare message structures, and component spikes using
                  multi-tree Isolation Forest scoring—clearly marked as exploratory leads.
                </p>
              </div>
            </div>

            <div className="bg-[#F8FBFF] border border-[#DCE8FA] rounded-2xl p-7 flex items-start gap-5 shadow-2xs">
              <div className="w-12 h-12 rounded-xl bg-[#EBF2FF] border border-[#D4E4FC] flex items-center justify-center shrink-0">
                <Layers className="w-6 h-6 text-[#1769FF]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#10264D]">
                  Explainable Root-Cause Hypotheses &amp; Incident Correlation
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Correlates nearby events by component, timestamp proximity, and shared request IDs.
                  Generates cautious, evidence-backed possible causes and recommended investigation
                  steps—explicitly stating when evidence is insufficient.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3 — How It Works */}
      <section
        id="how-it-works"
        className="py-20 bg-[#F4F8FF]/65 border-b border-[#DCE8FA] scroll-mt-16"
      >
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#10264D] tracking-tight">
              How the Analysis Pipeline Works
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Four deterministic stages from raw file upload to exportable incident diagnostics.
            </p>
          </div>

          <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div
              className="hidden lg:block absolute top-[18px] left-10 right-10 h-px bg-[#DCE8FA]"
              aria-hidden="true"
            />

            <div className="relative">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#EBF2FF] border border-[#C9DDFB] text-[#1769FF] font-mono text-xs font-bold mb-4 relative z-10">
                01
              </span>
              <h3 className="text-base font-bold text-[#10264D]">
                01. Upload &amp; Extract
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Validates file format and extracts raw text or CSV rows while catching empty,
                corrupted, encrypted, or image-only PDFs honestly.
              </p>
            </div>

            <div className="relative">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#EBF2FF] border border-[#C9DDFB] text-[#1769FF] font-mono text-xs font-bold mb-4 relative z-10">
                02
              </span>
              <h3 className="text-base font-bold text-[#10264D]">
                02. Contextual Parsing
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Parses ISO, syslog, CLF, JSON, and unstructured formats, distinguishing explicit
                log levels from inferred severity patterns.
              </p>
            </div>

            <div className="relative">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#EBF2FF] border border-[#C9DDFB] text-[#1769FF] font-mono text-xs font-bold mb-4 relative z-10">
                03
              </span>
              <h3 className="text-base font-bold text-[#10264D]">
                03. NLP Grouping &amp; ML
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Clusters similar failures using TF-IDF cosine similarity and evaluates statistical
                outliers via Isolation Forest.
              </p>
            </div>

            <div className="relative">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#EBF2FF] border border-[#C9DDFB] text-[#1769FF] font-mono text-xs font-bold mb-4 relative z-10">
                04
              </span>
              <h3 className="text-base font-bold text-[#10264D]">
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

      {/* Section 4 — Evidence-First Diagnostics */}
      <section
        id="about"
        className="relative overflow-hidden py-20 bg-gradient-to-br from-[#F4F8FF] via-[#ECF3FF] to-[#E4EEFF] border-b border-[#DCE8FA] scroll-mt-16"
      >
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full opacity-55"
          viewBox="0 0 1440 360"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0,260 C320,180 620,320 980,220 C1180,165 1340,210 1440,180 L1440,360 L0,360 Z"
            fill="#DCE8FA"
            fillOpacity="0.65"
          />
          <path
            d="M0,300 C380,235 740,340 1120,270 C1280,240 1380,260 1440,245 L1440,360 L0,360 Z"
            fill="#C7DDFC"
            fillOpacity="0.4"
          />
        </svg>

        <div className="relative z-10 max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#1769FF] mb-3">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Evidence-First Diagnostics</span>
            </div>
            <h2
              className="font-display text-2xl sm:text-3xl font-bold text-[#10264D] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Transparent Local Analysis Without Fabricated Claims
            </h2>
            <p className="mt-4 text-base text-slate-600 leading-relaxed">
              Log Tracer relies on explainable regular-expression parsing, TF-IDF similarity, and
              Isolation Forest anomaly scoring rather than opaque black-box guesses. When a log file
              contains zero errors or lacks timestamps, Log Tracer reports that accurately instead
              of inventing incidents.
            </p>
          </div>

          <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-4">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="px-6 py-3 bg-[#1769FF] hover:bg-[#0F56DB] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-md shadow-[#1769FF]/20"
            >
              Upload Log File
            </button>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="px-6 py-3 bg-white border border-[#DCE8FA] hover:bg-[#F4F8FF] text-[#10264D] text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-2xs"
            >
              Open Dashboard
            </button>
          </div>
        </div>
      </section>

      {/* Section 5 — Footer */}
      <footer className="mt-auto bg-white py-7">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-600">
          <div className="flex items-center gap-2.5 text-center sm:text-left">
            <Activity className="w-4 h-4 text-[#1769FF] shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-display font-bold text-[#10264D]">LOG TRACER</strong> — Server
              Log Error Detection &amp; Root-Cause Summarizer
            </span>
          </div>
          <div className="flex items-center gap-6 font-medium">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="hover:text-[#1769FF] transition-colors whitespace-nowrap"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="hover:text-[#1769FF] transition-colors whitespace-nowrap"
            >
              Upload Logs
            </button>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="hover:text-[#1769FF] transition-colors whitespace-nowrap"
            >
              History
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
