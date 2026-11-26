import { AlertCircle, AlertOctagon, AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import type { LogSeverity, SeveritySource } from '../types/logTracer';

interface SeverityLabelProps {
  severity: LogSeverity;
  source?: SeveritySource;
  showSource?: boolean;
}

export function SeverityLabel({ severity, source, showSource = false }: SeverityLabelProps) {
  let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
  let Icon = Info;

  switch (severity) {
    case 'Critical':
      badgeClass = 'bg-red-50 text-red-700 border-red-200 font-semibold';
      Icon = AlertOctagon;
      break;
    case 'High':
      badgeClass = 'bg-red-50 text-red-600 border-red-200 font-medium';
      Icon = AlertCircle;
      break;
    case 'Medium':
      badgeClass = 'bg-amber-50 text-amber-700 border-amber-200 font-medium';
      Icon = AlertTriangle;
      break;
    case 'Low':
      badgeClass = 'bg-[#F4F8FF] text-[#1769FF] border-[#DCE8FA] font-medium';
      Icon = ShieldAlert;
      break;
    default:
      badgeClass = 'bg-slate-100 text-slate-600 border-slate-200';
      Icon = Info;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 border rounded-md text-xs whitespace-nowrap shrink-0 ${badgeClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{severity}</span>
      {showSource && source && (
        <span className="opacity-70 font-normal">
          · {source}
        </span>
      )}
    </span>
  );
}
