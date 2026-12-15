import { supabase, isSupabaseConfigured } from './supabaseClient';

export interface ExportStats {
  employees: number;
  attendance: number;
  payments: number;
  leaves: number;
  corrections: number;
  businessName: string;
  businessCode: string;
}

export interface ExportResult {
  filename: string;
  stats: ExportStats;
}

// Helper to format date strings to DD-MM-YYYY (e.g., 24-09-2026)
function formatWorkdayDate(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateStr;
}

/**
 * Service to export authoritative Employee Records from Supabase to an Excel (.xlsx) file.
 * NOTE: As required, this function performs FRESH queries directly against Supabase.
 * It NEVER uses cached UI state, localStorage, or dummy data.
 */
export const excelExportService = {
  async exportEmployeeRecords(businessCode: string): Promise<ExportResult> {
    if (!businessCode || typeof businessCode !== 'string' || !businessCode.trim()) {
      throw new Error('Valid authenticated business code is required for export.');
    }

    const cleanBusinessCode = businessCode.trim();

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase client is not configured. Authoritative database connection required.');
    }

    // 1. Verify business in Supabase
    const { data: businessData, error: businessError } = await supabase
      .from('businesses')
      .select('code, name, email, mobile, owner_name, city, state')
      .eq('code', cleanBusinessCode)
      .maybeSingle();

    if (businessError) {
      console.error('[excelExportService] Failed to query business from Supabase:', businessError);
      throw new Error(`Database error verifying business: ${businessError.message}`);
    }

    const businessName = businessData?.name || cleanBusinessCode;

    // 2. Fresh query: Get all employees belonging to this business from Supabase
    const { data: workers, error: workersError } = await supabase
      .from('workers')
      .select('*')
      .eq('business_code', cleanBusinessCode)
      .order('full_name', { ascending: true });

    if (workersError) {
      console.error('[excelExportService] Failed to query workers from Supabase:', workersError);
      throw new Error(`Database error querying employees: ${workersError.message}`);
    }

    const workerList = workers || [];
    const workerIds = workerList.map(w => w.id).filter(Boolean);

    // Create lookup map for worker details
    const workerMap = new Map<string, any>();
    workerList.forEach(w => {
      workerMap.set(w.id, w);
    });

    let attendanceList: any[] = [];
    let paymentsList: any[] = [];
    let leavesList: any[] = [];
    let correctionsList: any[] = [];

    // 3. Fresh queries for related tables if workers exist
    if (workerIds.length > 0) {
      // Attendance records
      const { data: attData, error: attError } = await supabase
        .from('attendance')
        .select('*')
        .in('worker_id', workerIds)
        .order('date', { ascending: false });

      if (attError) {
        console.warn('[excelExportService] Attendance query warning:', attError);
      } else {
        attendanceList = attData || [];
      }

      // Payments records
      const { data: payData, error: payError } = await supabase
        .from('payments')
        .select('*')
        .in('worker_id', workerIds)
        .order('pay_date', { ascending: false });

      if (payError) {
        console.warn('[excelExportService] Payments query warning:', payError);
      } else {
        paymentsList = payData || [];
      }

      // Leave Requests
      const { data: leaveData, error: leaveError } = await supabase
        .from('leave_requests')
        .select('*')
        .in('worker_id', workerIds)
        .order('start_date', { ascending: false });

      if (leaveError) {
        console.warn('[excelExportService] Leave requests query warning:', leaveError);
      } else {
        leavesList = leaveData || [];
      }

      // Corrections
      const { data: corrData, error: corrError } = await supabase
        .from('corrections')
        .select('*')
        .in('worker_id', workerIds)
        .order('date', { ascending: false });

      if (corrError) {
        console.warn('[excelExportService] Corrections query warning:', corrError);
      } else {
        correctionsList = corrData || [];
      }
    }

    // 4. Transform data for Excel sheets (dynamically load xlsx on-demand)
    const XLSX = await import('xlsx');
    const workbook = XLSX.utils.book_new();

    // Sheet 1: Employees
    const employeeRows = workerList.map((w, idx) => ({
      'S.No': idx + 1,
      'Employee ID': w.id || '',
      'Full Name': w.full_name || '',
      'Mobile Number': w.mobile_number || '',
      'Email Address': w.email_address || '',
      'Designation': w.designation || '',
      'Department': w.department || '',
      'Payment Type': w.payment_type || 'Monthly',
      'Salary Amount': typeof w.salary_amount === 'number' ? w.salary_amount : parseFloat(w.salary_amount || '0') || 0,
      'Joining Date': w.joining_date || '',
      'Status': w.status || 'Active',
      'PIN Status': w.pin_status || '',
      'Invitation Status': w.invitation_status || '',
      'Profile Completed': w.profile_completed ? 'Yes' : 'No',
      'Date of Birth': w.dob || '',
      'City': w.city || '',
      'State': w.state || '',
      'Postal Code': w.postal_code || '',
      'Created At': w.created_at || ''
    }));

    const wsEmployees = XLSX.utils.json_to_sheet(
      employeeRows.length > 0
        ? employeeRows
        : [{ 'Status': 'No employee records found in Supabase database' }]
    );
    XLSX.utils.book_append_sheet(workbook, wsEmployees, 'Employees');

    // Sheet 2: Attendance Records
    const attendanceRows = attendanceList.map((a) => {
      const worker = workerMap.get(a.worker_id);
      return {
        'Employee ID': a.worker_id || '',
        'Employee Name': worker?.full_name || 'Unknown',
        'Workday Date': formatWorkdayDate(a.date),
        'Check-In Time': a.check_in || '—',
        'Check-Out Time': a.check_out || '—',
        'Total Duration': a.total_duration || '—',
        'Overtime': a.ot_hours || '—',
        'Status': a.status || 'Present',
        'Notes': a.manager_notes || ''
      };
    });

    const wsAttendance = XLSX.utils.json_to_sheet(
      attendanceRows.length > 0
        ? attendanceRows
        : [{ 'Status': 'No attendance records found in Supabase database' }]
    );
    XLSX.utils.book_append_sheet(workbook, wsAttendance, 'Attendance');

    // Sheet 3: Payments & Payroll
    const paymentRows = paymentsList.map((p, idx) => {
      const worker = workerMap.get(p.worker_id);
      return {
        'S.No': idx + 1,
        'Payment ID': p.id || '',
        'Employee ID': p.worker_id || '',
        'Employee Name': worker?.full_name || 'Unknown',
        'Period Name': p.period_name || '',
        'Period Range': p.period_range || '',
        'Pay Date': p.pay_date || '',
        'Base Salary': Number(p.base_salary || 0),
        'Bonus': Number(p.bonus || 0),
        'Advances': Number(p.advances || 0),
        'Deductions': Number(p.deductions || 0),
        'Net Pay': Number(p.net_pay || 0),
        'Payment Status': p.status || 'Pending'
      };
    });

    const wsPayments = XLSX.utils.json_to_sheet(
      paymentRows.length > 0
        ? paymentRows
        : [{ 'Status': 'No payment records found in Supabase database' }]
    );
    XLSX.utils.book_append_sheet(workbook, wsPayments, 'Payroll & Payments');

    // Sheet 4: Leave Requests
    const leaveRows = leavesList.map((l, idx) => {
      const worker = workerMap.get(l.worker_id);
      return {
        'S.No': idx + 1,
        'Request ID': l.id || '',
        'Employee ID': l.worker_id || '',
        'Employee Name': l.worker_name || worker?.full_name || 'Unknown',
        'Leave Type': l.type || '',
        'Start Date': l.start_date || '',
        'End Date': l.end_date || '',
        'Reason': l.reason || '',
        'Status': l.status || 'Pending',
        'Created At': l.created_at || ''
      };
    });

    const wsLeaves = XLSX.utils.json_to_sheet(
      leaveRows.length > 0
        ? leaveRows
        : [{ 'Status': 'No leave requests found in Supabase database' }]
    );
    XLSX.utils.book_append_sheet(workbook, wsLeaves, 'Leave Requests');

    // Sheet 5: Corrections
    const correctionRows = correctionsList.map((c, idx) => {
      const worker = workerMap.get(c.worker_id);
      return {
        'S.No': idx + 1,
        'Correction ID': c.id || '',
        'Employee ID': c.worker_id || '',
        'Employee Name': c.worker_name || worker?.full_name || 'Unknown',
        'Workday Date': c.date || '',
        'Current In': c.current_check_in || '—',
        'Current Out': c.current_check_out || '—',
        'Requested In': c.requested_check_in || '—',
        'Requested Out': c.requested_check_out || '—',
        'Reason': c.reason || '',
        'Status': c.status || 'Pending',
        'Manager Notes': c.manager_notes || '',
        'Processed At': c.processed_at || ''
      };
    });

    const wsCorrections = XLSX.utils.json_to_sheet(
      correctionRows.length > 0
        ? correctionRows
        : [{ 'Status': 'No correction requests found in Supabase database' }]
    );
    XLSX.utils.book_append_sheet(workbook, wsCorrections, 'Corrections');

    // Auto-fit column widths for each sheet
    const allSheets = [
      { name: 'Employees', sheet: wsEmployees, rows: employeeRows },
      { name: 'Attendance', sheet: wsAttendance, rows: attendanceRows },
      { name: 'Payroll & Payments', sheet: wsPayments, rows: paymentRows },
      { name: 'Leave Requests', sheet: wsLeaves, rows: leaveRows },
      { name: 'Corrections', sheet: wsCorrections, rows: correctionRows }
    ];

    allSheets.forEach(({ sheet, rows }) => {
      if (rows.length > 0) {
        const keys = Object.keys(rows[0]);
        sheet['!cols'] = keys.map(k => {
          let maxLen = k.length;
          rows.forEach((r: any) => {
            const val = String(r[k] ?? '');
            if (val.length > maxLen) maxLen = Math.min(val.length, 40);
          });
          return { wch: Math.max(maxLen + 3, 10) };
        });
      }
    });

    // 5. Generate and trigger download
    const dateStr = new Date().toISOString().slice(0, 10);
    const safeBizCode = cleanBusinessCode.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `Employee_Records_${safeBizCode}_${dateStr}.xlsx`;

    const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    return {
      filename,
      stats: {
        employees: workerList.length,
        attendance: attendanceList.length,
        payments: paymentsList.length,
        leaves: leavesList.length,
        corrections: correctionsList.length,
        businessName,
        businessCode: cleanBusinessCode
      }
    };
  }
};

export default excelExportService;
