import { Attendance, LeaveRequest } from '../types';

export interface AttendanceStatusResult {
  status: 'Not Checked In' | 'Working' | 'Completed' | 'Absent' | 'Leave' | 'Half Day' | 'Weekly Off' | 'Holiday' | string;
  badgeBg: string;      // Tailwind background class
  badgeText: string;    // Tailwind text color class
  badgeBorder: string;  // Tailwind border class
  statusClass: string;  // Combined Tailwind class for badges
  iconName: string;
}

/**
 * Checks whether the current time or date has passed the attendance cutoff time.
 * Default cutoff hour is 19 (7:00 PM).
 */
export function isAfterAttendanceCutoff(dateStr: string, cutoffHour: number = 19): boolean {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`;

  if (dateStr < todayStr) {
    // Past date -> workday is ended -> after cutoff
    return true;
  }
  if (dateStr > todayStr) {
    // Future date -> cutoff has not passed
    return false;
  }
  // Today -> check if current local hour is past the cutoff hour
  return now.getHours() >= cutoffHour;
}

/**
 * Evaluates attendance status according to operational business rules:
 * - Before attendance cutoff & no check-in: "Not Checked In" (Orange)
 * - Checked in & active: "Working" (Green)
 * - Checked in & checked out: "Completed" (Blue)
 * - After attendance cutoff & no check-in: "Absent" (Red)
 */
export function computeEmployeeAttendanceStatus(
  workerId: string,
  dateStr: string,
  attendanceList: Attendance[],
  leavesList: LeaveRequest[] = [],
  cutoffHour: number = 19
): AttendanceStatusResult {
  const record = attendanceList.find(a => a.workerId === workerId && a.date === dateStr);

  // 1. If an attendance record exists for this worker on this date
  if (record) {
    if (record.checkIn && !record.checkOut) {
      return {
        status: 'Working',
        badgeBg: 'bg-emerald-50',
        badgeText: 'text-emerald-800',
        badgeBorder: 'border-emerald-200',
        statusClass: 'bg-emerald-100 text-emerald-800 border border-emerald-300/40',
        iconName: 'update'
      };
    }
    if (record.checkIn && record.checkOut) {
      return {
        status: 'Completed',
        badgeBg: 'bg-blue-50',
        badgeText: 'text-blue-800',
        badgeBorder: 'border-blue-200',
        statusClass: 'bg-blue-100 text-blue-800 border border-blue-300/40',
        iconName: 'check_circle'
      };
    }
    if (record.status === 'Half Day') {
      return {
        status: 'Half Day',
        badgeBg: 'bg-amber-50',
        badgeText: 'text-amber-800',
        badgeBorder: 'border-amber-200',
        statusClass: 'bg-amber-100 text-amber-800 border border-amber-300/40',
        iconName: 'brightness_medium'
      };
    }
    if (record.status === 'Absent') {
      return {
        status: 'Absent',
        badgeBg: 'bg-rose-50',
        badgeText: 'text-rose-800',
        badgeBorder: 'border-rose-200',
        statusClass: 'bg-rose-100 text-rose-800 border border-rose-300/40',
        iconName: 'cancel'
      };
    }
    if (record.status === 'Leave') {
      return {
        status: 'Leave',
        badgeBg: 'bg-sky-50',
        badgeText: 'text-sky-800',
        badgeBorder: 'border-sky-200',
        statusClass: 'bg-sky-100 text-sky-800 border border-sky-300/40',
        iconName: 'event_busy'
      };
    }
  }

  // 2. Check for approved leave
  const isOnLeave = leavesList.some(
    l => l.workerId === workerId &&
         l.status === 'Approved' &&
         dateStr >= l.startDate &&
         dateStr <= l.endDate
  );
  if (isOnLeave) {
    return {
      status: 'Leave',
      badgeBg: 'bg-sky-50',
      badgeText: 'text-sky-800',
      badgeBorder: 'border-sky-200',
      statusClass: 'bg-purple-100 text-purple-800 border border-purple-300/40',
      iconName: 'event_busy'
    };
  }

  // 3. Weekly Off (Sunday)
  const d = new Date(dateStr + 'T00:00:00');
  if (d.getDay() === 0) {
    return {
      status: 'Weekly Off',
      badgeBg: 'bg-purple-50',
      badgeText: 'text-purple-800',
      badgeBorder: 'border-purple-200',
      statusClass: 'bg-purple-100 text-purple-800 border border-purple-300/40',
      iconName: 'weekend'
    };
  }

  // 4. No check-in exists: Check whether attendance cutoff has passed
  if (isAfterAttendanceCutoff(dateStr, cutoffHour)) {
    return {
      status: 'Absent',
      badgeBg: 'bg-rose-50',
      badgeText: 'text-rose-800',
      badgeBorder: 'border-rose-200',
      statusClass: 'bg-rose-100 text-rose-800 border border-rose-300/40',
      iconName: 'cancel'
    };
  }

  // 5. Workday is still active -> Before attendance cutoff
  return {
    status: 'Not Checked In',
    badgeBg: 'bg-amber-50',
    badgeText: 'text-amber-800',
    badgeBorder: 'border-amber-200',
    statusClass: 'bg-amber-100 text-amber-800 border border-amber-300/40',
    iconName: 'pending'
  };
}
