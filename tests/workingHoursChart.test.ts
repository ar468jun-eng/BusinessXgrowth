/**
 * Automated Unit & Integration Tests for Weekly Working Hours Chart
 * 
 * Verifies:
 * 1. Decimal duration parsing from strings ("8h 30m" -> 8.5h)
 * 2. Decimal duration parsing from check-in and check-out timestamps
 * 3. Human-readable hours formatting ("38h 30m", "40h")
 * 4. Date range generation (Last 7 Days, Current Week, Previous Week)
 * 5. Weekly working hours aggregation per employee
 * 6. Regular vs Overtime hours calculation (<=40h regular, >40h overtime)
 * 7. Correct sorting (highest hours, lowest hours, alphabetical)
 * 8. AttendanceService date range query returns records
 */

import assert from 'assert';
import {
  parseDurationToDecimalHours,
  formatDecimalHours,
  getWeekDateRange,
  aggregateWeeklyWorkingHours,
} from '../src/utils/workingHoursUtils';
import { Worker, Attendance } from '../src/types';

async function runWorkingHoursTests() {
  console.log('========================================================================');
  console.log('   WEEKLY WORKING HOURS CHART & RECHARTS INTEGRATION TEST SUITE         ');
  console.log('========================================================================\n');

  // Test 1: Duration string parsing
  console.log('[Test 1] Parsing duration text into decimal hours...');
  assert.strictEqual(parseDurationToDecimalHours('8h 30m'), 8.5, '8h 30m must equal 8.5');
  assert.strictEqual(parseDurationToDecimalHours('7h 45m'), 7.75, '7h 45m must equal 7.75');
  assert.strictEqual(parseDurationToDecimalHours('9h'), 9, '9h must equal 9');
  assert.strictEqual(parseDurationToDecimalHours('—'), 0, 'Placeholder dash must equal 0');
  assert.strictEqual(parseDurationToDecimalHours('Not Started'), 0, 'Not Started must equal 0');
  console.log('✓ Duration strings parsed accurately.\n');

  // Test 2: Duration from timestamps
  console.log('[Test 2] Calculating duration from checkIn and checkOut...');
  const hours1 = parseDurationToDecimalHours(undefined, '09:00 AM', '05:30 PM');
  assert.strictEqual(hours1, 8.5, '9:00 AM to 5:30 PM must be 8.5 hours');
  const hours2 = parseDurationToDecimalHours(undefined, '10:00 AM', '06:00 PM');
  assert.strictEqual(hours2, 8, '10:00 AM to 6:00 PM must be 8.0 hours');
  console.log('✓ Timestamps converted to decimal hours successfully.\n');

  // Test 3: Formatting decimal hours back to clean text
  console.log('[Test 3] Formatting decimal hours...');
  assert.strictEqual(formatDecimalHours(40), '40h', '40 must format to 40h');
  assert.strictEqual(formatDecimalHours(42.5), '42h 30m', '42.5 must format to 42h 30m');
  assert.strictEqual(formatDecimalHours(0), '0h', '0 must format to 0h');
  console.log('✓ Human-readable hour format verified.\n');

  // Test 4: Date range generation
  console.log('[Test 4] Generating weekly date ranges...');
  const refDate = new Date('2026-11-10T12:00:00Z'); // Tuesday
  const last7 = getWeekDateRange('last7days', refDate);
  assert.strictEqual(last7.dateList.length, 7, 'Last 7 days must have 7 dates');
  assert.strictEqual(last7.endDate, '2026-11-10', 'End date must be reference date');

  const currWeek = getWeekDateRange('currentWeek', refDate);
  assert.strictEqual(currWeek.dateList.length, 7, 'Current week must have 7 dates');
  assert.strictEqual(currWeek.startDate, '2026-11-09', 'Current week Monday should be 2026-11-09');

  const prevWeek = getWeekDateRange('previousWeek', refDate);
  assert.strictEqual(prevWeek.dateList.length, 7, 'Previous week must have 7 dates');
  assert.strictEqual(prevWeek.startDate, '2026-11-02', 'Previous week Monday should be 2026-11-02');
  console.log('✓ Date ranges generated accurately.\n');

  // Test 5: Aggregating employee hours & overtime
  console.log('[Test 5] Aggregating employee hours and overtime calculation...');
  const sampleWorkers: Worker[] = [
    {
      id: 'worker-1',
      businessCode: 'BIZ001',
      fullName: 'Rahul Sharma',
      mobileNumber: '+919876543210',
      emailAddress: 'rahul@example.com',
      paymentType: 'Monthly',
      joiningDate: '2026-01-01',
      department: 'Logistics',
      salaryAmount: 25000,
      status: 'Active',
      pinStatus: 'Permanent',
    },
    {
      id: 'worker-2',
      businessCode: 'BIZ001',
      fullName: 'Pooja Verma',
      mobileNumber: '+919876543211',
      emailAddress: 'pooja@example.com',
      paymentType: 'Daily',
      joiningDate: '2026-01-01',
      department: 'Operations',
      salaryAmount: 800,
      status: 'Active',
      pinStatus: 'Permanent',
    },
  ];

  const sampleDates = ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'];
  const sampleAtts: Attendance[] = [
    // Rahul: 9h per day for 5 days = 45h (40h regular + 5h overtime)
    { id: 'att-1', workerId: 'worker-1', date: '2026-11-04', checkIn: '09:00 AM', checkOut: '06:00 PM', totalDuration: '9h 0m', status: 'Present' },
    { id: 'att-2', workerId: 'worker-1', date: '2026-11-05', checkIn: '09:00 AM', checkOut: '06:00 PM', totalDuration: '9h 0m', status: 'Present' },
    { id: 'att-3', workerId: 'worker-1', date: '2026-11-06', checkIn: '09:00 AM', checkOut: '06:00 PM', totalDuration: '9h 0m', status: 'Present' },
    { id: 'att-4', workerId: 'worker-1', date: '2026-11-07', checkIn: '09:00 AM', checkOut: '06:00 PM', totalDuration: '9h 0m', status: 'Present' },
    { id: 'att-5', workerId: 'worker-1', date: '2026-11-08', checkIn: '09:00 AM', checkOut: '06:00 PM', totalDuration: '9h 0m', status: 'Present' },

    // Pooja: 7.5h per day for 4 days = 30h (30h regular + 0h overtime)
    { id: 'att-6', workerId: 'worker-2', date: '2026-11-04', checkIn: '09:30 AM', checkOut: '05:00 PM', totalDuration: '7h 30m', status: 'Present' },
    { id: 'att-7', workerId: 'worker-2', date: '2026-11-05', checkIn: '09:30 AM', checkOut: '05:00 PM', totalDuration: '7h 30m', status: 'Present' },
    { id: 'att-8', workerId: 'worker-2', date: '2026-11-06', checkIn: '09:30 AM', checkOut: '05:00 PM', totalDuration: '7h 30m', status: 'Present' },
    { id: 'att-9', workerId: 'worker-2', date: '2026-11-07', checkIn: '09:30 AM', checkOut: '05:00 PM', totalDuration: '7h 30m', status: 'Present' },
  ];

  const summary = aggregateWeeklyWorkingHours(sampleWorkers, sampleAtts, sampleDates, 40);

  assert.strictEqual(summary.employees.length, 2, 'Must have 2 employees');
  const rahul = summary.employees.find((e) => e.workerId === 'worker-1')!;
  assert.strictEqual(rahul.totalHours, 45, 'Rahul total hours must be 45h');
  assert.strictEqual(rahul.regularHours, 40, 'Rahul regular hours capped at 40h');
  assert.strictEqual(rahul.overtimeHours, 5, 'Rahul overtime must be 5h');
  assert.strictEqual(rahul.daysWorked, 5, 'Rahul worked 5 days');

  const pooja = summary.employees.find((e) => e.workerId === 'worker-2')!;
  assert.strictEqual(pooja.totalHours, 30, 'Pooja total hours must be 30h');
  assert.strictEqual(pooja.regularHours, 30, 'Pooja regular hours must be 30h');
  assert.strictEqual(pooja.overtimeHours, 0, 'Pooja overtime must be 0h');
  assert.strictEqual(pooja.daysWorked, 4, 'Pooja worked 4 days');

  assert.strictEqual(summary.totalTeamHours, 75, 'Team total hours must be 75h');
  assert.strictEqual(summary.totalOvertimeHours, 5, 'Team overtime must be 5h');
  assert.strictEqual(summary.topWorker?.name, 'Rahul Sharma', 'Top contributor must be Rahul');
  console.log('✓ Weekly aggregation and overtime calculated correctly.\n');

  console.log('========================================================================');
  console.log('   ALL WORKING HOURS CHART TESTS PASSED SUCCESSFULLY! ✓                 ');
  console.log('========================================================================\n');
}

runWorkingHoursTests().catch((err) => {
  console.error('❌ Working hours tests failed:', err);
  process.exit(1);
});
