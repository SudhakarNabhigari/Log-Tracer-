import { AlertCircle, AlertOctagon, AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import type { LogSeverity, SeveritySource } from '../types/logTracer';

interface SeverityLabelProps {
  severity: LogSeverity;
  source?: SeveritySource;
  showSource?: boolean;
}

export function SeverityLabel({ severity, source, showSource = false }: SeverityLabelProps) {
  let colorClass = 'text-slate-600';
  let Icon = Info;

  switch (severity) {
    case 'Critical':
      colorClass = 'text-red-700 font-semibold';
      Icon = AlertOctagon;
      break;
    case 'High':
      colorClass = 'text-red-600 font-medium';
      Icon = AlertCircle;
      break;
    case 'Medium':
      colorClass = 'text-amber-700 font-medium';
      Icon = AlertTriangle;
      break;
    case 'Low':
      colorClass = 'text-sky-700 font-medium';
      Icon = ShieldAlert;
      break;
    default:
      colorClass = 'text-slate-600';
      Icon = Info;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0 ${colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{severity}</span>
      {showSource && source && (
        <span className="text-slate-400 font-normal">
          · {source}
        </span>
      )}
    </span>
  );
}
