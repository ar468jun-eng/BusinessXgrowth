import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  Cell,
} from 'recharts';
import { Worker, Attendance } from '../types';
import { attendanceService, workerService } from '../services/supabase';
import {
  getWeekDateRange,
  aggregateWeeklyWorkingHours,
  EmployeeWeeklyHours,
  WeeklyHoursSummary,
} from '../utils/workingHoursUtils';

interface WeeklyWorkingHoursChartProps {
  businessCode: string;
  className?: string;
  title?: string;
  subtitle?: string;
  onWorkerClick?: (workerId: string) => void;
}

type RangeType = 'last7days' | 'currentWeek' | 'previousWeek';
type SortType = 'highest' | 'lowest' | 'name';
type ViewMode = 'stacked' | 'total';
type PresentationMode = 'chart' | 'rank';

export default function WeeklyWorkingHoursChart({
  businessCode,
  className = '',
  title = 'Weekly Working Hours Summary',
  subtitle = 'Visual analysis of total shift hours and overtime per employee',
  onWorkerClick,
}: WeeklyWorkingHoursChartProps) {
  const [rangeType, setRangeType] = useState<RangeType>('last7days');
  const [sortType, setSortType] = useState<SortType>('highest');
  const [viewMode, setViewMode] = useState<ViewMode>('stacked');
  const [presentationMode, setPresentationMode] = useState<PresentationMode>('chart');
  const [standardTarget, setStandardTarget] = useState<number>(40);

  const [workers, setWorkers] = useState<Worker[]>([]);
  const [attendances, setAttendances] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Calculate selected date range
  const dateRange = useMemo(() => getWeekDateRange(rangeType), [rangeType]);

  // Load workers and attendance records for the date range
  useEffect(() => {
    let isCancelled = false;

    async function loadData() {
      if (!businessCode) return;
      setLoading(true);
      try {
        const [workersList, attsList] = await Promise.all([
          workerService.getByBusiness(businessCode),
          attendanceService.getBusinessAttendanceForDateRange(
            businessCode,
            dateRange.startDate,
            dateRange.endDate
          ),
        ]);

        if (!isCancelled) {
          setWorkers(workersList);
          setAttendances(attsList);
        }
      } catch (err) {
        console.error('[WeeklyWorkingHoursChart] Error loading data:', err);
      } finally {
        if (!isCancelled) setLoading(false);
      }
    }

    loadData();
    return () => {
      isCancelled = true;
    };
  }, [businessCode, dateRange.startDate, dateRange.endDate]);

  // Aggregate summary
  const summary: WeeklyHoursSummary = useMemo(() => {
    return aggregateWeeklyWorkingHours(workers, attendances, dateRange.dateList, standardTarget);
  }, [workers, attendances, dateRange.dateList, standardTarget]);

  // Sort employee data for chart display
  const chartData = useMemo(() => {
    const list = [...summary.employees];
    if (sortType === 'highest') {
      return list.sort((a, b) => b.totalHours - a.totalHours);
    }
    if (sortType === 'lowest') {
      return list.sort((a, b) => a.totalHours - b.totalHours);
    }
    return list.sort((a, b) => a.workerName.localeCompare(b.workerName));
  }, [summary.employees, sortType]);

  // Custom high-contrast accessible tooltip
  const CustomTooltip = ({ active, payload }: any) => {
    if (!active || !payload || !payload.length) return null;
    const data: EmployeeWeeklyHours = payload[0]?.payload;
    if (!data) return null;

    return (
      <div className="bg-slate-900/95 text-white p-3.5 rounded-xl shadow-xl border border-slate-700/80 backdrop-blur-md max-w-xs text-xs space-y-2">
        <div className="flex items-center gap-2.5 pb-2 border-b border-slate-700/60">
          {data.avatarUrl ? (
            <img src={data.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover border border-slate-600" />
          ) : (
            <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-xs">
              {data.workerName.charAt(0)}
            </div>
          )}
          <div>
            <h4 className="font-bold text-slate-100 text-sm leading-tight">{data.workerName}</h4>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
              <span>{data.department}</span>
              <span aria-hidden="true">·</span>
              <span>{data.paymentType} Rate</span>
            </div>
          </div>
        </div>

        <div className="space-y-1.5 pt-1">
          <div className="flex justify-between items-center text-slate-300">
            <span>Total Hours Worked:</span>
            <span className="font-bold font-mono text-emerald-400 text-sm">{data.formattedTotal}</span>
          </div>

          <div className="flex justify-between items-center text-slate-400 text-[11px]">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-xs bg-blue-500 inline-block"></span>
              Regular Hours:
            </span>
            <span className="font-mono text-slate-200">{data.formattedRegular}</span>
          </div>

          {data.overtimeHours > 0 && (
            <div className="flex justify-between items-center text-amber-400 text-[11px]">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-amber-500 inline-block"></span>
                Overtime Hours:
              </span>
              <span className="font-mono font-bold">+{data.formattedOvertime}</span>
            </div>
          )}

          <div className="flex justify-between items-center text-slate-400 text-[11px] pt-1 border-t border-slate-800">
            <span>Days Worked:</span>
            <span className="text-slate-200">{data.daysWorked} of 7 days</span>
          </div>

          <div className="flex justify-between items-center text-slate-400 text-[11px]">
            <span>Average Shift:</span>
            <span className="text-slate-200">{data.avgHoursPerDay} hrs/day</span>
          </div>
        </div>
      </div>
    );
  };

  // Calculate dynamic width for horizontal scroll when many employees are present
  const dynamicChartMinWidth = useMemo(() => {
    // Give at least 56px per employee so labels never collide and bars are easily tappable
    return Math.max(320, chartData.length * 56);
  }, [chartData.length]);

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden ${className}`}>
      {/* Header Container */}
      <div className="p-4 sm:p-6 border-b border-slate-100 space-y-3 sm:space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 sm:gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100 shrink-0">
                <span className="material-symbols-outlined text-xl">bar_chart</span>
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 tracking-tight truncate">{title}</h3>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs text-slate-500 mt-0.5">
                  <span className="hidden sm:inline">{subtitle}</span>
                  <span className="hidden sm:inline" aria-hidden="true">·</span>
                  <span className="font-mono font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md text-[11px]">
                    {dateRange.startDate} to {dateRange.endDate}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Range Selector Tabs (Touch-friendly & Horizontally Scrollable on Mobile) */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar touch-manipulation w-full md:w-auto">
            <button
              type="button"
              onClick={() => setRangeType('last7days')}
              className={`flex-1 md:flex-none px-3 py-2 sm:py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap min-h-[44px] md:min-h-0 flex items-center justify-center active:scale-95 ${
                rangeType === 'last7days'
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              onClick={() => setRangeType('currentWeek')}
              className={`flex-1 md:flex-none px-3 py-2 sm:py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap min-h-[44px] md:min-h-0 flex items-center justify-center active:scale-95 ${
                rangeType === 'currentWeek'
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Current Week
            </button>
            <button
              type="button"
              onClick={() => setRangeType('previousWeek')}
              className={`flex-1 md:flex-none px-3 py-2 sm:py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap min-h-[44px] md:min-h-0 flex items-center justify-center active:scale-95 ${
                rangeType === 'previousWeek'
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Previous Week
            </button>
          </div>
        </div>

        {/* Metric Summary Ribbon (Mobile-optimized Grid) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-1">
          <div className="bg-slate-50/90 p-3 sm:p-3.5 rounded-xl border border-slate-200/70 flex flex-col justify-between">
            <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">Total Hours</span>
            <div className="flex flex-wrap items-baseline gap-1 mt-0.5">
              <span className="text-lg sm:text-xl font-black text-slate-900 font-mono">{summary.totalTeamHours}h</span>
              {summary.totalOvertimeHours > 0 && (
                <span className="text-[11px] font-bold text-amber-600 font-mono">
                  (+{summary.totalOvertimeHours}h OT)
                </span>
              )}
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block truncate">Across all employees</span>
          </div>

          <div className="bg-slate-50/90 p-3 sm:p-3.5 rounded-xl border border-slate-200/70 flex flex-col justify-between">
            <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">Active Workers</span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-lg sm:text-xl font-black text-slate-900 font-mono">{summary.activeWorkersCount}</span>
              <span className="text-xs text-slate-400 font-mono">/ {workers.length}</span>
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block truncate">Recorded shifts</span>
          </div>

          <div className="bg-slate-50/90 p-3 sm:p-3.5 rounded-xl border border-slate-200/70 flex flex-col justify-between">
            <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">Avg per Worker</span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-lg sm:text-xl font-black text-slate-900 font-mono">{summary.averageHoursPerWorker}h</span>
              <span className="text-xs text-slate-400">/ wk</span>
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block truncate">Active employee avg</span>
          </div>

          <div className="bg-slate-50/90 p-3 sm:p-3.5 rounded-xl border border-slate-200/70 flex flex-col justify-between">
            <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">Top Contributor</span>
            <div className="mt-0.5 min-w-0">
              {summary.topWorker ? (
                <div className="flex items-center gap-1.5 truncate">
                  <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">{summary.topWorker.name}</span>
                  <span className="text-xs font-black text-blue-600 font-mono shrink-0">
                    {summary.topWorker.hours}h
                  </span>
                </div>
              ) : (
                <span className="text-xs sm:text-sm font-bold text-slate-400">No shifts yet</span>
              )}
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block truncate">Highest weekly hours</span>
          </div>
        </div>

        {/* Filter & Presentation Toolbar (Mobile Responsive) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs border-t border-slate-100">
          <div className="flex items-center justify-between sm:justify-start gap-2.5">
            {/* View Presentation Switcher: Chart vs Ranked List */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setPresentationMode('chart')}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all min-h-[38px] active:scale-95 ${
                  presentationMode === 'chart'
                    ? 'bg-white shadow-xs text-blue-600 font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Bar Chart View"
              >
                <span className="material-symbols-outlined text-base">bar_chart</span>
                <span className="hidden xs:inline">Chart</span>
              </button>
              <button
                type="button"
                onClick={() => setPresentationMode('rank')}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all min-h-[38px] active:scale-95 ${
                  presentationMode === 'rank'
                    ? 'bg-white shadow-xs text-blue-600 font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Employee Card / Rank View"
              >
                <span className="material-symbols-outlined text-base">format_list_bulleted</span>
                <span className="hidden xs:inline">Ranked List</span>
              </button>
            </div>

            {/* Sort selector */}
            <div className="flex items-center gap-1 text-slate-600">
              <select
                value={sortType}
                onChange={(e) => setSortType(e.target.value as SortType)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-800 font-medium focus:outline-hidden focus:ring-1 focus:ring-blue-500 cursor-pointer min-h-[38px]"
                aria-label="Sort employees by"
              >
                <option value="highest">Highest Hours</option>
                <option value="lowest">Lowest Hours</option>
                <option value="name">Name (A-Z)</option>
              </select>
            </div>

            {/* Stacked vs Total selector (visible in Chart mode) */}
            {presentationMode === 'chart' && (
              <div className="hidden sm:flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('stacked')}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    viewMode === 'stacked' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Regular + OT
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('total')}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    viewMode === 'total' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Total Only
                </button>
              </div>
            )}
          </div>

          {/* Color Legend */}
          <div className="flex items-center gap-3 text-[11px] text-slate-600 overflow-x-auto no-scrollbar py-0.5">
            <span className="flex items-center gap-1.5 shrink-0">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block"></span>
              <span>Regular (≤{standardTarget}h)</span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block"></span>
              <span>Overtime (&gt;{standardTarget}h)</span>
            </span>
            <span className="items-center gap-1.5 hidden md:flex shrink-0">
              <span className="w-4 h-0.5 border-t border-dashed border-slate-400 inline-block"></span>
              <span>{standardTarget}h Target</span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Area: Chart or Mobile-First Ranked Cards */}
      <div className="p-3 sm:p-6">
        {loading ? (
          <div className="h-72 flex flex-col items-center justify-center text-slate-400">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mb-3"></div>
            <p className="text-xs font-semibold">Compiling weekly working hours...</p>
          </div>
        ) : chartData.length === 0 ? (
          <div className="h-72 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center p-6">
            <span className="material-symbols-outlined text-4xl text-slate-300 mb-2">group_off</span>
            <h4 className="text-sm font-bold text-slate-800 mb-1">No Active Employees Registered</h4>
            <p className="text-xs text-slate-500 max-w-sm mb-4">
              Add employees to your workspace roster to track and visualize weekly working hours.
            </p>
          </div>
        ) : summary.totalTeamHours === 0 ? (
          <div className="h-72 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center p-6">
            <span className="material-symbols-outlined text-4xl text-slate-300 mb-2">schedule</span>
            <h4 className="text-sm font-bold text-slate-800 mb-1">No Shifts Logged for {dateRange.label}</h4>
            <p className="text-xs text-slate-500 max-w-md">
              None of your {workers.length} employees have recorded attendance between{' '}
              <strong className="text-slate-700">{dateRange.startDate}</strong> and{' '}
              <strong className="text-slate-700">{dateRange.endDate}</strong>.
            </p>
          </div>
        ) : presentationMode === 'chart' ? (
          /* Presentation 1: Interactive Bar Chart with Mobile Horizontal Scrolling */
          <div>
            {/* Mobile horizontal scroll hint when many employees */}
            {chartData.length > 5 && (
              <div className="sm:hidden flex items-center justify-between text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1.5 rounded-lg mb-2 border border-slate-200/60">
                <span className="flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm text-blue-600">swipe</span>
                  <span>Swipe sideways to view all {chartData.length} employees</span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">({chartData.length} total)</span>
              </div>
            )}

            <div className="w-full overflow-x-auto no-scrollbar pb-2 touch-manipulation">
              <div
                className="h-80"
                style={{
                  minWidth: chartData.length > 6 ? `${dynamicChartMinWidth}px` : '100%',
                }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    margin={{ top: 20, right: 15, left: -15, bottom: 25 }}
                    onClick={(e: any) => {
                      if (e?.activePayload?.[0]?.payload?.workerId && onWorkerClick) {
                        onWorkerClick(e.activePayload[0].payload.workerId);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                    <XAxis
                      dataKey="shortName"
                      tick={{ fill: '#475569', fontSize: 11, fontWeight: 600 }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                      interval={0}
                      angle={chartData.length > 6 ? -25 : 0}
                      textAnchor={chartData.length > 6 ? 'end' : 'middle'}
                      height={chartData.length > 6 ? 48 : 32}
                    />
                    <YAxis
                      unit="h"
                      width={38}
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      domain={[0, (dataMax: number) => Math.max(45, Math.ceil(dataMax + 5))]}
                    />
                    <Tooltip content={<CustomTooltip />} cursor={{ fill: '#F8FAFC' }} />

                    {/* Standard target benchmark */}
                    <ReferenceLine
                      y={standardTarget}
                      stroke="#94A3B8"
                      strokeDasharray="4 4"
                      label={{
                        value: `${standardTarget}h Target`,
                        fill: '#64748B',
                        fontSize: 10,
                        position: 'top',
                      }}
                    />

                    {viewMode === 'stacked' ? (
                      <>
                        <Bar
                          dataKey="regularHours"
                          name="Regular Hours"
                          stackId="hoursStack"
                          fill="#2563EB"
                          radius={[0, 0, 0, 0]}
                          maxBarSize={44}
                        />
                        <Bar
                          dataKey="overtimeHours"
                          name="Overtime Hours"
                          stackId="hoursStack"
                          fill="#F59E0B"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={44}
                        />
                      </>
                    ) : (
                      <Bar
                        dataKey="totalHours"
                        name="Total Hours"
                        fill="#2563EB"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={44}
                      >
                        {chartData.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={entry.overtimeHours > 0 ? '#1D4ED8' : '#2563EB'}
                          />
                        ))}
                      </Bar>
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Quick Insights Footer */}
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-blue-600">touch_app</span>
                <span>
                  Tap on any bar to open detailed attendance registers for that employee.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-700 font-mono">{chartData.length} employees shown</span>
              </div>
            </div>
          </div>
        ) : (
          /* Presentation 2: Mobile-First Ranked Employee Cards */
          <div className="space-y-2.5">
            <div className="flex items-center justify-between pb-1 text-xs text-slate-500 px-1">
              <span>Ranked by logged shift hours ({dateRange.label})</span>
              <span className="font-semibold text-slate-700 font-mono">{chartData.length} workers</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {chartData.map((emp, index) => {
                const percentOfTarget = Math.min(100, Math.round((emp.totalHours / standardTarget) * 100));
                const regularPercent = Math.min(100, Math.round((emp.regularHours / standardTarget) * 100));
                const overtimePercent = Math.min(100, Math.round((emp.overtimeHours / standardTarget) * 100));

                return (
                  <div
                    key={emp.workerId}
                    onClick={() => onWorkerClick && onWorkerClick(emp.workerId)}
                    className="p-3.5 bg-slate-50/70 hover:bg-blue-50/50 rounded-xl border border-slate-200/80 transition-all cursor-pointer active:scale-[0.99] touch-manipulation group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {/* Rank Badge */}
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                            index === 0
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : index === 1
                              ? 'bg-slate-200 text-slate-800'
                              : index === 2
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-white text-slate-600 border border-slate-200'
                          }`}
                        >
                          {index + 1}
                        </span>

                        {emp.avatarUrl ? (
                          <img
                            src={emp.avatarUrl}
                            alt=""
                            className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                            {emp.workerName.charAt(0)}
                          </div>
                        )}

                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                            {emp.workerName}
                          </h4>
                          <p className="text-[10px] text-slate-500 truncate">
                            {emp.department} • {emp.paymentType}
                          </p>
                        </div>
                      </div>

                      {/* Total Hours Metric */}
                      <div className="text-right shrink-0">
                        <div className="flex items-baseline justify-end gap-1">
                          <span className="text-sm font-black text-slate-900 font-mono">
                            {emp.formattedTotal}
                          </span>
                        </div>
                        {emp.overtimeHours > 0 ? (
                          <span className="text-[10px] font-bold text-amber-600 font-mono">
                            +{emp.formattedOvertime} OT
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400">
                            {emp.daysWorked} days logged
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Progress Bar of Target (40h) */}
                    <div className="mt-2.5 space-y-1">
                      <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden flex">
                        <div
                          className="bg-blue-600 h-full transition-all"
                          style={{ width: `${regularPercent}%` }}
                          title={`Regular: ${emp.formattedRegular}`}
                        />
                        {overtimePercent > 0 && (
                          <div
                            className="bg-amber-500 h-full transition-all"
                            style={{ width: `${overtimePercent}%` }}
                            title={`Overtime: ${emp.formattedOvertime}`}
                          />
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>
                          {percentOfTarget}% of {standardTarget}h target
                        </span>
                        <span>Avg: {emp.avgHoursPerDay}h/day</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
