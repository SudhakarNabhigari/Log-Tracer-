import { useState, type ReactNode } from 'react';
import {
  Activity,
  ChevronRight,
  FileText,
  History,
  Home,
  LayoutGrid,
  Menu,
  Play,
  Plus,
  UploadCloud,
  X,
} from 'lucide-react';

export type AppRoute = 'landing' | 'dashboard' | 'upload' | 'results' | 'history';

interface SidebarLayoutProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  breadcrumb: string;
  hasActiveAnalysis: boolean;
  children: ReactNode;
}

export function SidebarLayout({
  activeRoute,
  onNavigate,
  breadcrumb,
  hasActiveAnalysis,
  children,
}: SidebarLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{
    id: AppRoute;
    label: string;
    icon: typeof LayoutGrid;
    disabled?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
    { id: 'upload', label: 'Upload Logs', icon: UploadCloud },
    {
      id: 'results',
      label: 'Analysis Results',
      icon: FileText,
      disabled: !hasActiveAnalysis,
    },
    { id: 'history', label: 'Analysis History', icon: History },
  ];

  const handleSelect = (route: AppRoute, disabled?: boolean) => {
    if (disabled) return;
    onNavigate(route);
    setMobileOpen(false);
  };

  const breadcrumbParts = breadcrumb.split(' · ');

  const SidebarContent = (
    <div className="relative flex flex-col h-full bg-gradient-to-b from-[#06183D] via-[#0B2353] to-[#081A42] text-slate-200 overflow-hidden select-none">
      {/* Decorative subtle bottom-left blue wave matching reference screenshots */}
      <svg
        className="pointer-events-none absolute bottom-0 left-0 w-full h-44 opacity-70"
        viewBox="0 0 240 160"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="sidebarWave1" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1769FF" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0A3075" stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id="sidebarWave2" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2E8BFF" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#10264D" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <path
          d="M0,70 C55,40 110,95 170,65 C205,48 225,55 240,68 L240,160 L0,160 Z"
          fill="url(#sidebarWave1)"
        />
        <path
          d="M0,105 C60,78 135,125 200,92 C220,82 232,88 240,95 L240,160 L0,160 Z"
          fill="url(#sidebarWave2)"
        />
      </svg>

      {/* Brand Lockup */}
      <div className="relative z-10 px-5 pt-5 pb-6 flex items-center">
        <button
          type="button"
          onClick={() => handleSelect('landing')}
          className="flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1769FF] rounded-lg"
        >
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1769FF] to-[#0C46B8] flex items-center justify-center shadow-md shadow-[#1769FF]/30 shrink-0">
            <Activity className="w-5 h-5 text-white" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block font-display text-base font-bold tracking-tight text-white whitespace-nowrap leading-tight">
              LOG TRACER
            </span>
            <span className="block text-[11px] text-blue-200/70 whitespace-nowrap leading-tight mt-0.5">
              AI Log Analysis Platform
            </span>
          </span>
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="relative z-10 flex-1 px-3 space-y-1.5" aria-label="Workspace Navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={() => handleSelect(item.id, item.disabled)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                isActive
                  ? 'bg-gradient-to-r from-[#1769FF] to-[#1D74FF] text-white shadow-md shadow-[#1769FF]/30'
                  : item.disabled
                  ? 'text-slate-400/50 cursor-not-allowed'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Overview Link */}
      <div className="relative z-10 px-3 py-4 border-t border-white/10">
        <button
          type="button"
          onClick={() => handleSelect('landing')}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
        >
          <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Overview Page</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F8FF] text-[#10264D]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 bg-[#06183D]">
        <div className="sticky top-0 h-screen">{SidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#06183D]/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-3 z-20 p-2 text-slate-300 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#F4F8FF]">
        {/* Top Breadcrumb Header */}
        <header className="h-14 bg-white border-b border-[#DCE8FA] px-4 sm:px-7 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#10264D] rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav className="flex items-center gap-2 text-sm min-w-0 truncate" aria-label="Breadcrumb">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="p-1.5 rounded-lg bg-[#F4F8FF] text-[#1769FF] hover:bg-[#E5EFFF] transition-colors shrink-0"
                aria-label="Go to Dashboard"
              >
                <Home className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="text-slate-500 hover:text-[#10264D] transition-colors whitespace-nowrap"
              >
                Log Tracer
              </button>
              {breadcrumbParts.map((part, idx) => (
                <span key={`${part}-${idx}`} className="flex items-center gap-2 min-w-0">
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span
                    className={`truncate ${
                      idx === breadcrumbParts.length - 1
                        ? 'font-semibold text-[#10264D]'
                        : 'text-slate-500'
                    }`}
                  >
                    {part}
                  </span>
                </span>
              ))}
            </nav>
          </div>

          {activeRoute !== 'dashboard' && (
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1769FF] hover:bg-[#0F56DB] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1769FF] focus-visible:ring-offset-2"
            >
              {activeRoute === 'results' ? (
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Analyze New Log</span>
            </button>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:px-7 lg:py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
