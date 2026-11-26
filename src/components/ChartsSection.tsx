import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ComponentStat, TimelineBucket } from '../types/logTracer';

interface ChartsSectionProps {
  severityDistribution: { name: string; count: number }[];
  categoryDistribution: { name: string; count: number }[];
  timeline: TimelineBucket[];
  componentAnalysis: ComponentStat[];
}

const SEVERITY_COLORS: Record<string, string> = {
  Critical: '#DC2626',
  High: '#EA580C',
  Medium: '#D97706',
  Low: '#0284C7',
  Informational: '#64748B',
};

export function ChartsSection({
  severityDistribution,
  categoryDistribution,
  timeline,
  componentAnalysis,
}: ChartsSectionProps) {
  const topComponents = componentAnalysis.slice(0, 8).map((c) => ({
    component: c.component.length > 18 ? `${c.component.slice(0, 16)}..` : c.component,
    errors: c.errorCount,
    warnings: c.warningCount,
  }));

  const topCategories = categoryDistribution.slice(0, 8).map((c) => ({
    name: c.name.replace(' Errors', ''),
    count: c.count,
  }));

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {/* 1. Error Frequency Over Time */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-baseline justify-between gap-4 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Error Frequency Over Time</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Errors and warnings grouped across extracted timestamp intervals
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {timeline.length} interval(s)
          </span>
        </div>

        {timeline.length === 0 ? (
          <div className="h-60 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
            No timestamps were present in the uploaded logs to construct a time-series chart.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeline} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="bucketLabel"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#CBD5E1' }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="errorCount"
                  name="Errors"
                  stroke="#DC2626"
                  strokeWidth={2}
                  fill="#DC2626"
                  fillOpacity={0.14}
                />
                <Area
                  type="monotone"
                  dataKey="warningCount"
                  name="Warnings"
                  stroke="#D97706"
                  strokeWidth={2}
                  fill="#D97706"
                  fillOpacity={0.12}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* 2. Severity Distribution */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-baseline justify-between gap-4 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Severity Distribution</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Breakdown of parsed log records by assigned severity level
            </p>
          </div>
        </div>

        {severityDistribution.length === 0 ? (
          <div className="h-60 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
            No severity records available.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={severityDistribution}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#CBD5E1' }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Records" radius={[4, 4, 0, 0]} maxBarSize={44}>
                  {severityDistribution.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={SEVERITY_COLORS[entry.name] || '#2563EB'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* 3. Error Category Distribution */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-baseline justify-between gap-4 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Error Category Distribution</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Classification of error and warning records by problem domain
            </p>
          </div>
        </div>

        {topCategories.length === 0 ? (
          <div className="h-60 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
            No error or warning categories detected in this log dataset.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topCategories}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#CBD5E1' }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={110}
                  tick={{ fontSize: 11, fill: '#334155' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Occurrences" fill="#0284C7" radius={[0, 4, 4, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* 4. Component-Wise Error Distribution */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-baseline justify-between gap-4 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Component-Wise Error Distribution</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Affected services and modules ranked by detected error and warning counts
            </p>
          </div>
        </div>

        {topComponents.length === 0 ? (
          <div className="h-60 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
            No component-level errors or warnings detected.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topComponents} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="component"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#CBD5E1' }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="errors" name="Errors" stackId="a" fill="#2563EB" maxBarSize={38} />
                <Bar
                  dataKey="warnings"
                  name="Warnings"
                  stackId="a"
                  fill="#F59E0B"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={38}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
