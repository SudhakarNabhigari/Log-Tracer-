import { Layers, PieChart as PieChartIcon } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ComponentStat,
  ComponentVolumeStat,
  KindDistributionItem,
  TimelineBucket,
} from '../types/logTracer';

interface ChartsSectionProps {
  severityDistribution: { name: string; count: number }[];
  kindDistribution?: KindDistributionItem[];
  categoryDistribution: { name: string; count: number }[];
  timeline: TimelineBucket[];
  componentAnalysis: ComponentStat[];
  componentVolume?: ComponentVolumeStat[];
}

const KIND_COLORS: Record<string, string> = {
  ERROR: '#DC2626',
  WARNING: '#F59E0B',
  INFO: '#1769FF',
  DEBUG: '#64748B',
};

const SEVERITY_COLORS: Record<string, string> = {
  Critical: '#B91C1C',
  High: '#DC2626',
  Medium: '#F59E0B',
  Low: '#1769FF',
  Informational: '#64748B',
};

const TOOLTIP_STYLE = {
  backgroundColor: '#10264D',
  border: '1px solid #1E3A6E',
  borderRadius: '8px',
  color: '#FFFFFF',
  fontSize: '12px',
  padding: '8px 12px',
};

export function SeverityDonutChart({
  kindDistribution,
  severityDistribution,
  totalRecords,
}: {
  kindDistribution?: KindDistributionItem[];
  severityDistribution: { name: string; count: number }[];
  totalRecords: number;
}) {
  const data =
    kindDistribution && kindDistribution.length > 0
      ? kindDistribution
      : severityDistribution.map((s) => ({
          name: s.name.toUpperCase(),
          count: s.count,
          percentage:
            totalRecords > 0 ? Number(((s.count / totalRecords) * 100).toFixed(1)) : 0,
        }));

  const nonZero = data.filter((d) => d.count > 0);
  const sum = data.reduce((acc, d) => acc + d.count, 0);

  return (
    <section className="bg-white border border-[#DCE8FA] rounded-xl p-5 flex flex-col justify-between h-full shadow-2xs">
      <div className="flex items-start gap-2.5 mb-3">
        <div className="w-8 h-8 rounded-lg bg-[#EEF4FF] border border-[#DCE8FA] flex items-center justify-center shrink-0">
          <PieChartIcon className="w-4 h-4 text-[#1769FF]" aria-hidden="true" />
        </div>
        <div>
          <h3 className="text-base font-bold text-[#10264D]">
            Log Severity Distribution
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Breakdown across ERROR, WARNING, INFO, and DEBUG log classifications
          </p>
        </div>
      </div>

      {nonZero.length === 0 ? (
        <div className="h-56 flex items-center justify-center text-sm text-slate-500 border border-dashed border-[#DCE8FA] rounded-xl">
          No severity records available.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center my-auto">
          <div className="sm:col-span-6 h-52 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={nonZero}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={54}
                  outerRadius={80}
                  paddingAngle={nonZero.length > 1 ? 2 : 0}
                  strokeWidth={0}
                >
                  {nonZero.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={
                        KIND_COLORS[entry.name] ||
                        SEVERITY_COLORS[entry.name] ||
                        '#1769FF'
                      }
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value, name) => [
                    `${Number(value).toLocaleString()} records`,
                    String(name),
                  ]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold font-mono tabular-nums text-[#10264D]">
                {sum.toLocaleString()}
              </span>
              <span className="text-[11px] text-slate-500">Total Events</span>
            </div>
          </div>

          <div className="sm:col-span-6 divide-y divide-[#EDF3FC]">
            {data.map((item) => {
              const color =
                KIND_COLORS[item.name] || SEVERITY_COLORS[item.name] || '#1769FF';
              return (
                <div
                  key={item.name}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-[#10264D]">{item.name}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <span className="font-bold text-[#10264D]">
                      {item.count.toLocaleString()}
                    </span>
                    <span className="text-slate-500 w-11 text-right">
                      {item.percentage.toFixed(1)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export function ComponentVolumeCard({
  componentVolume,
  componentAnalysis,
  totalRecords,
}: {
  componentVolume?: ComponentVolumeStat[];
  componentAnalysis: ComponentStat[];
  totalRecords: number;
}) {
  const rows: ComponentVolumeStat[] =
    componentVolume && componentVolume.length > 0
      ? componentVolume
      : componentAnalysis.map((c) => ({
          component: c.component,
          totalRecords: c.totalRecords,
          errorCount: c.errorCount,
          warningCount: c.warningCount,
          infoCount: Math.max(0, c.totalRecords - c.errorCount - c.warningCount),
          debugCount: 0,
          percentageOfTotal:
            totalRecords > 0
              ? Number(((c.totalRecords / totalRecords) * 100).toFixed(1))
              : 0,
        }));

  const topRows = rows.slice(0, 8);
  const chartData = topRows.map((r) => ({
    component: r.component.length > 18 ? `${r.component.slice(0, 16)}..` : r.component,
    fullName: r.component,
    errors: r.errorCount,
    warnings: r.warningCount,
    other: Math.max(0, r.totalRecords - r.errorCount - r.warningCount),
  }));

  return (
    <section className="bg-white border border-[#DCE8FA] rounded-xl overflow-hidden h-full shadow-2xs flex flex-col">
      <div className="px-5 py-4 border-b border-[#DCE8FA] flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#EEF4FF] border border-[#DCE8FA] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4 text-[#1769FF]" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#10264D]">
              Component-Wise Log Analysis
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Server services ranked by total log volume with error and warning breakdown
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F4F8FF] border border-[#DCE8FA] text-xs font-mono font-semibold text-[#1769FF] tabular-nums shrink-0">
          {rows.length} component(s)
        </span>
      </div>

      {topRows.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500">
          No component records found in this log file.
        </div>
      ) : (
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center flex-1">
          <div className="lg:col-span-5 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 0, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EEFB" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#DCE8FA' }}
                />
                <YAxis
                  type="category"
                  dataKey="component"
                  width={118}
                  tick={{ fontSize: 10, fill: '#10264D' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="errors" name="Errors" stackId="a" fill="#DC2626" maxBarSize={16} />
                <Bar dataKey="warnings" name="Warnings" stackId="a" fill="#F59E0B" maxBarSize={16} />
                <Bar
                  dataKey="other"
                  name="Info / Debug"
                  stackId="a"
                  fill="#4A8CFF"
                  radius={[0, 4, 4, 0]}
                  maxBarSize={16}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="lg:col-span-7 overflow-x-auto border border-[#E6EEF9] rounded-xl bg-[#FAFBFD]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE8FA] bg-[#F4F8FF] text-[#10264D] font-semibold">
                  <th className="py-2.5 px-3">Component</th>
                  <th className="py-2.5 px-2 text-right">Total Events</th>
                  <th className="py-2.5 px-2 text-right">Errors</th>
                  <th className="py-2.5 px-2 text-right">Warnings</th>
                  <th className="py-2.5 px-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF3FC] font-mono tabular-nums bg-white">
                {topRows.map((row) => (
                  <tr key={row.component} className="hover:bg-[#F4F8FF]/60">
                    <td className="py-2 px-3 font-medium text-[#10264D] truncate max-w-[170px]">
                      {row.component}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-800">
                      {row.totalRecords.toLocaleString()}
                    </td>
                    <td
                      className={`py-2 px-2 text-right font-semibold ${
                        row.errorCount > 0 ? 'text-red-600' : 'text-slate-400'
                      }`}
                    >
                      {row.errorCount.toLocaleString()}
                    </td>
                    <td
                      className={`py-2 px-2 text-right font-semibold ${
                        row.warningCount > 0 ? 'text-amber-600' : 'text-slate-400'
                      }`}
                    >
                      {row.warningCount.toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-600">
                      {row.percentageOfTotal.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

export function TimelineChartCard({ timeline }: { timeline: TimelineBucket[] }) {
  const spikeBuckets = timeline.filter((b) => b.isSpike);

  return (
    <section className="bg-white border border-[#DCE8FA] rounded-xl p-6 shadow-2xs">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-5">
        <div>
          <h3 className="text-base font-bold text-[#10264D]">
            Log Event Timeline
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Errors and warnings across extracted timestamp intervals
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-500 shrink-0">
          <span>{timeline.length} interval(s)</span>
          {spikeBuckets.length > 0 && (
            <span className="text-amber-700 font-semibold">
              {spikeBuckets.length} spike interval(s)
            </span>
          )}
        </div>
      </div>

      {timeline.length === 0 ? (
        <div className="h-64 flex items-center justify-center text-sm text-slate-500 border border-dashed border-[#DCE8FA] rounded-xl px-4 text-center">
          No timestamps were present in the uploaded logs to construct a time-series chart.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeline} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EEFB" vertical={false} />
                <XAxis
                  dataKey="bucketLabel"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#DCE8FA' }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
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
                  stroke="#F59E0B"
                  strokeWidth={2}
                  fill="#F59E0B"
                  fillOpacity={0.12}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EDF3FC] text-xs text-slate-600">
            <div className="flex items-center gap-5">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-600" aria-hidden="true" />
                <span>Errors</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
                <span>Warnings</span>
              </span>
            </div>
            {spikeBuckets.length > 0 && (
              <span className="font-mono text-xs text-amber-700">
                Spike windows: {spikeBuckets.map((b) => b.bucketLabel).join(', ')}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function CategoryDistributionCard({
  categoryDistribution,
}: {
  categoryDistribution: { name: string; count: number }[];
}) {
  const topCategories = categoryDistribution.slice(0, 8).map((c) => ({
    name: c.name.replace(' Errors', ''),
    count: c.count,
  }));

  return (
    <section className="bg-white border border-[#DCE8FA] rounded-xl p-6 shadow-2xs">
      <div className="mb-5">
        <h3 className="text-base font-bold text-[#10264D]">
          Error Category Breakdown
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Classification of error and warning records by problem domain
        </p>
      </div>

      {topCategories.length === 0 ? (
        <div className="h-64 flex items-center justify-center text-sm text-slate-500 border border-dashed border-[#DCE8FA] rounded-xl">
          No error or warning categories detected in this log dataset.
        </div>
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={topCategories}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 16, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E5EEFB" horizontal={false} />
              <XAxis
                type="number"
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickLine={false}
                axisLine={{ stroke: '#DCE8FA' }}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={116}
                tick={{ fontSize: 11, fill: '#10264D' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar
                dataKey="count"
                name="Occurrences"
                fill="#1769FF"
                radius={[0, 4, 4, 0]}
                maxBarSize={22}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

export function ChartsSection({
  severityDistribution,
  kindDistribution,
  categoryDistribution,
  timeline,
  componentAnalysis,
  componentVolume,
}: ChartsSectionProps) {
  const totalRecords =
    kindDistribution?.reduce((a, b) => a + b.count, 0) ||
    severityDistribution.reduce((a, b) => a + b.count, 0);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <TimelineChartCard timeline={timeline} />
      <SeverityDonutChart
        kindDistribution={kindDistribution}
        severityDistribution={severityDistribution}
        totalRecords={totalRecords}
      />
      <CategoryDistributionCard categoryDistribution={categoryDistribution} />
      <ComponentVolumeCard
        componentVolume={componentVolume}
        componentAnalysis={componentAnalysis}
        totalRecords={totalRecords}
      />
    </div>
  );
}
