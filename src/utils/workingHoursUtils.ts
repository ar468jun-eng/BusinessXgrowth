import { Attendance, Worker } from '../types';

export interface EmployeeWeeklyHours {
  workerId: string;
  workerName: string;
  shortName: string;
  avatarUrl?: string;
  department: string;
  paymentType: string;
  totalHours: number;
  regularHours: number;
  overtimeHours: number;
  daysWorked: number;
  avgHoursPerDay: number;
  formattedTotal: string;
  formattedRegular: string;
  formattedOvertime: string;
  dailyHours: Record<string, number>;
}

export interface WeeklyHoursSummary {
  employees: EmployeeWeeklyHours[];
  totalTeamHours: number;
  totalRegularHours: number;
  totalOvertimeHours: number;
  activeWorkersCount: number;
  averageHoursPerWorker: number;
  topWorker: { name: string; hours: number; avatarUrl?: string } | null;
  startDate: string;
  endDate: string;
  dateList: string[];
}

/**
 * Converts duration text like "8h 30m" or check-in/out times into decimal hours (e.g. 8.5)
 */
export function parseDurationToDecimalHours(
  durationText?: string,
  checkIn?: string,
  checkOut?: string
): number {
  if (durationText && durationText !== '—' && durationText !== 'Not Started') {
    const match = durationText.match(/(\d+)\s*h(?:\s*(\d+)\s*m)?/i);
    if (match) {
      const hours = parseInt(match[1], 10) || 0;
      const minutes = match[2] ? parseInt(match[2], 10) : 0;
      return Math.round((hours + minutes / 60) * 100) / 100;
    }
  }

  // Calculate from check-in and check-out if duration text is missing
  if (checkIn && checkOut) {
    try {
      const parseTime = (str: string) => {
        const parts = str.trim().split(' ');
        const [hStr, mStr] = (parts[0] || '0:0').split(':');
        let h = parseInt(hStr, 10);
        const m = parseInt(mStr || '0', 10);
        const mod = parts[1]?.toUpperCase();
        if (mod === 'PM' && h < 12) h += 12;
        if (mod === 'AM' && h === 12) h = 0;
        return h * 60 + m;
      };

      const startMin = parseTime(checkIn);
      const endMin = parseTime(checkOut);
      let diffMin = endMin - startMin;
      if (diffMin < 0) diffMin += 24 * 60; // Crosses midnight
      return Math.round((diffMin / 60) * 100) / 100;
    } catch {
      return 0;
    }
  }

  return 0;
}

/**
 * Format decimal hours (e.g. 38.5) into clean human-readable text ("38h 30m")
 */
export function formatDecimalHours(hours: number): string {
  if (!hours || hours <= 0) return '0h';
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/**
 * Generates ISO date strings for a given week range
 */
export function getWeekDateRange(
  rangeType: 'last7days' | 'currentWeek' | 'previousWeek',
  referenceDate: Date = new Date()
): { startDate: string; endDate: string; label: string; dateList: string[] } {
  const toISO = (d: Date) => d.toISOString().split('T')[0];
  const dateList: string[] = [];

  if (rangeType === 'last7days') {
    // 7 days ending today
    const end = new Date(referenceDate);
    const start = new Date(referenceDate);
    start.setDate(end.getDate() - 6);

    for (let i = 6; i >= 0; i--) {
      const d = new Date(referenceDate);
      d.setDate(end.getDate() - i);
      dateList.push(toISO(d));
    }

    return {
      startDate: toISO(start),
      endDate: toISO(end),
      label: 'Last 7 Days',
      dateList,
    };
  }

  if (rangeType === 'currentWeek') {
    // Monday of current week to today (or Sunday)
    const current = new Date(referenceDate);
    const day = current.getDay();
    const diffToMonday = current.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
    const monday = new Date(current.setDate(diffToMonday));

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      dateList.push(toISO(d));
    }

    return {
      startDate: dateList[0],
      endDate: dateList[6],
      label: 'Current Week (Mon - Sun)',
      dateList,
    };
  }

  // previousWeek
  const current = new Date(referenceDate);
  const day = current.getDay();
  const diffToMonday = current.getDate() - day + (day === 0 ? -6 : 1) - 7;
  const monday = new Date(current.setDate(diffToMonday));

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    dateList.push(toISO(d));
  }

  return {
    startDate: dateList[0],
    endDate: dateList[6],
    label: 'Previous Week',
    dateList,
  };
}

/**
 * Aggregates attendance records across the selected dates per worker
 */
export function aggregateWeeklyWorkingHours(
  workers: Worker[],
  attendances: Attendance[],
  dateList: string[],
  standardWeeklyHours: number = 40
): WeeklyHoursSummary {
  const activeWorkers = workers.filter(
    (w) => w.status !== 'Deactivated' && w.status !== 'Archived'
  );

  const employees: EmployeeWeeklyHours[] = activeWorkers.map((worker) => {
    const workerAtts = attendances.filter(
      (a) => a.workerId === worker.id && dateList.includes(a.date)
    );

    const dailyHours: Record<string, number> = {};
    let totalWorkerHours = 0;
    let daysWorked = 0;

    dateList.forEach((dateStr) => {
      const rec = workerAtts.find((a) => a.date === dateStr);
      let dayHours = 0;

      if (rec) {
        dayHours = parseDurationToDecimalHours(rec.totalDuration, rec.checkIn, rec.checkOut);
        // If status was 'Present' without specific checkIn/Out, consider standard 8h
        if (dayHours === 0 && rec.status === 'Present') {
          dayHours = 8;
        }
      }

      dailyHours[dateStr] = dayHours;
      if (dayHours > 0) {
        totalWorkerHours += dayHours;
        daysWorked++;
      }
    });

    totalWorkerHours = Math.round(totalWorkerHours * 100) / 100;
    const regularHours = Math.min(totalWorkerHours, standardWeeklyHours);
    const overtimeHours = Math.max(0, Math.round((totalWorkerHours - regularHours) * 100) / 100);
    const avgHours = daysWorked > 0 ? Math.round((totalWorkerHours / daysWorked) * 10) / 10 : 0;

    const shortName = worker.fullName.split(' ')[0] || worker.fullName;

    return {
      workerId: worker.id,
      workerName: worker.fullName,
      shortName,
      avatarUrl: worker.avatarUrl || worker.profilePhoto,
      department: worker.department || 'General',
      paymentType: worker.paymentType || 'Daily',
      totalHours: totalWorkerHours,
      regularHours: Math.round(regularHours * 100) / 100,
      overtimeHours,
      daysWorked,
      avgHoursPerDay: avgHours,
      formattedTotal: formatDecimalHours(totalWorkerHours),
      formattedRegular: formatDecimalHours(regularHours),
      formattedOvertime: formatDecimalHours(overtimeHours),
      dailyHours,
    };
  });

  // Calculate team-wide totals
  const totalTeamHours = Math.round(employees.reduce((acc, e) => acc + e.totalHours, 0) * 100) / 100;
  const totalRegularHours = Math.round(employees.reduce((acc, e) => acc + e.regularHours, 0) * 100) / 100;
  const totalOvertimeHours = Math.round(employees.reduce((acc, e) => acc + e.overtimeHours, 0) * 100) / 100;
  const activeWorkersCount = employees.filter((e) => e.totalHours > 0).length;
  const averageHoursPerWorker =
    activeWorkersCount > 0
      ? Math.round((totalTeamHours / activeWorkersCount) * 10) / 10
      : 0;

  // Find top worker
  const sorted = [...employees].sort((a, b) => b.totalHours - a.totalHours);
  const top = sorted.length > 0 && sorted[0].totalHours > 0
    ? { name: sorted[0].workerName, hours: sorted[0].totalHours, avatarUrl: sorted[0].avatarUrl }
    : null;

  return {
    employees,
    totalTeamHours,
    totalRegularHours,
    totalOvertimeHours,
    activeWorkersCount,
    averageHoursPerWorker,
    topWorker: top,
    startDate: dateList[0],
    endDate: dateList[dateList.length - 1],
    dateList,
  };
}
