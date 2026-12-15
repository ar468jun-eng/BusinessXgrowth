import React, { useState, useEffect } from 'react';
import { Business, Worker, Attendance, Payment } from '../../types';
import { employeeService } from '../../services/employeeService';
import { attendanceService } from '../../services/attendanceService';
import { superAdminService } from '../../services/superAdminService';
import { emailService } from '../../services/emailService';

interface Props {
  business: Business;
  superAdminEmail: string;
  onRefresh: () => void;
}

export default function BusinessManagementEmployees({ business, superAdminEmail, onRefresh }: Props) {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
  const [viewingWorker, setViewingWorker] = useState<Worker | null>(null);
  const [workerAttendance, setWorkerAttendance] = useState<Attendance[]>([]);
  const [workerPayments, setWorkerPayments] = useState<Payment[]>([]);

  // Create Form State
  const [fullName, setFullName] = useState('');
  const [emailAddress, setEmailAddress] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [paymentType, setPaymentType] = useState<'Daily' | 'Monthly'>('Daily');
  const [salaryAmount, setSalaryAmount] = useState<number>(500);
  const [designation, setDesignation] = useState('');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().split('T')[0]);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadEmployees = async () => {
    setLoading(true);
    try {
      const list = await employeeService.getByBusiness(business.code);
      setWorkers(list);
    } catch (err) {
      console.error('Error loading employees:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEmployees();
  }, [business.code]);

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !mobileNumber.trim()) {
      setMessage({ type: 'error', text: 'Full Name and Mobile Number are required.' });
      return;
    }

    try {
      const tempPin = Math.floor(100000 + Math.random() * 900000).toString();
      const newWorker: Worker = {
        id: `emp-${Date.now()}`,
        businessCode: business.code,
        fullName: fullName.trim(),
        emailAddress: emailAddress.trim(),
        mobileNumber: mobileNumber.trim(),
        paymentType,
        salaryAmount: Number(salaryAmount),
        designation: designation.trim() || 'Worker',
        joiningDate,
        status: 'Active',
        pinStatus: 'Temporary',
        temporaryPin: tempPin,
        mustChangePassword: true,
        profileCompleted: false
      };

      await employeeService.addWorker(newWorker);

      // Log Audit
      superAdminService.logAudit(
        'EMPLOYEE_CREATED',
        `Created employee ${fullName} (${newWorker.id}) in business ${business.code}`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: newWorker.id, newValue: JSON.stringify(newWorker) }
      );

      // Send email if email provided
      if (emailAddress.trim()) {
        await emailService.sendEmployeeWelcomeEmail(
          emailAddress.trim(),
          fullName.trim(),
          business.name,
          business.code,
          tempPin
        );
      }

      setMessage({ type: 'success', text: `Employee ${fullName} created successfully! Temp PIN: ${tempPin}` });
      setShowCreateModal(false);
      resetCreateForm();
      loadEmployees();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to create employee.' });
    }
  };

  const handleUpdateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWorker) return;

    try {
      const oldWorker = workers.find(w => w.id === editingWorker.id);
      await employeeService.updateWorkerProfile(editingWorker.id, {
        fullName: editingWorker.fullName,
        emailAddress: editingWorker.emailAddress,
        mobileNumber: editingWorker.mobileNumber,
        paymentType: editingWorker.paymentType,
        salaryAmount: editingWorker.salaryAmount,
        designation: editingWorker.designation,
        joiningDate: editingWorker.joiningDate,
        status: editingWorker.status
      });

      superAdminService.logAudit(
        'EMPLOYEE_UPDATED',
        `Updated details for employee ${editingWorker.fullName} (${editingWorker.id})`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: editingWorker.id, oldValue: JSON.stringify(oldWorker), newValue: JSON.stringify(editingWorker) }
      );

      setMessage({ type: 'success', text: `Employee ${editingWorker.fullName} updated successfully.` });
      setEditingWorker(null);
      loadEmployees();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to update employee.' });
    }
  };

  const handleToggleStatus = async (worker: Worker) => {
    const nextStatus = worker.status === 'Deactivated' ? 'Active' : 'Deactivated';
    try {
      await employeeService.updateWorkerProfile(worker.id, { status: nextStatus });

      superAdminService.logAudit(
        nextStatus === 'Deactivated' ? 'EMPLOYEE_DEACTIVATED' : 'EMPLOYEE_ACTIVATED',
        `${nextStatus === 'Deactivated' ? 'Deactivated' : 'Activated'} employee ${worker.fullName} (${worker.id})`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: worker.id, oldValue: worker.status, newValue: nextStatus }
      );

      setMessage({ type: 'success', text: `Employee ${worker.fullName} is now ${nextStatus}.` });
      loadEmployees();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to change status.' });
    }
  };

  const handleResetPin = async (worker: Worker) => {
    const tempPin = Math.floor(100000 + Math.random() * 900000).toString();
    try {
      await employeeService.resetWorkerPin(worker.id, tempPin);

      superAdminService.logAudit(
        'EMPLOYEE_PIN_RESET',
        `Reset login PIN for employee ${worker.fullName} (${worker.id})`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: worker.id, newValue: tempPin }
      );

      if (worker.emailAddress) {
        await emailService.sendTemporaryPinEmail(worker.emailAddress, worker.fullName, tempPin);
      }

      setMessage({ type: 'success', text: `Temporary PIN for ${worker.fullName} reset to ${tempPin}` });
      loadEmployees();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to reset PIN.' });
    }
  };

  const handleDeleteWorker = async (worker: Worker) => {
    if (!window.confirm(`Are you sure you want to PERMANENTLY delete employee ${worker.fullName}? This cannot be undone.`)) {
      return;
    }

    try {
      await employeeService.deleteWorker(worker.id);

      superAdminService.logAudit(
        'EMPLOYEE_DELETED',
        `Deleted employee ${worker.fullName} (${worker.id}) from ${business.code}`,
        business.code,
        business.name,
        superAdminEmail,
        'WARNING',
        { employeeId: worker.id, oldValue: JSON.stringify(worker) }
      );

      setMessage({ type: 'success', text: `Employee ${worker.fullName} deleted permanently.` });
      loadEmployees();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to delete employee.' });
    }
  };

  const handleResendWelcome = async (worker: Worker) => {
    try {
      const tempPin = worker.temporaryPin || '123456';
      if (worker.emailAddress) {
        await emailService.sendEmployeeWelcomeEmail(
          worker.emailAddress,
          worker.fullName,
          business.name,
          business.code,
          tempPin
        );
      }

      superAdminService.logAudit(
        'EMPLOYEE_WELCOME_RESENT',
        `Resent onboarding welcome details to ${worker.fullName} (${worker.emailAddress})`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: worker.id }
      );

      setMessage({ type: 'success', text: `Welcome invitation resent to ${worker.fullName}.` });
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to send welcome email.' });
    }
  };

  const handleViewProfile = async (worker: Worker) => {
    setViewingWorker(worker);
    try {
      const att = await attendanceService.getByWorker(worker.id);
      setWorkerAttendance(att);
    } catch (err) {
      console.error('Error loading worker attendance profile:', err);
    }
  };

  const resetCreateForm = () => {
    setFullName('');
    setEmailAddress('');
    setMobileNumber('');
    setPaymentType('Daily');
    setSalaryAmount(500);
    setDesignation('');
  };

  const filteredWorkers = workers.filter((w) => {
    const matchSearch =
      w.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      w.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (w.mobileNumber && w.mobileNumber.includes(searchTerm)) ||
      (w.emailAddress && w.emailAddress.toLowerCase().includes(searchTerm.toLowerCase()));

    if (statusFilter === 'ACTIVE') return matchSearch && w.status === 'Active';
    if (statusFilter === 'DEACTIVATED') return matchSearch && w.status === 'Deactivated';
    return matchSearch;
  });

  return (
    <div className="space-y-6">
      {message && (
        <div className={`p-4 rounded-xl border flex items-center justify-between text-xs font-semibold ${
          message.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)}><span className="material-symbols-outlined text-sm">close</span></button>
        </div>
      )}

      {/* Control Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-surface p-4 rounded-2xl border border-outline-variant">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            placeholder="Search by name, ID, mobile, email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="px-3 py-1.5 bg-surface-container-low border border-outline-variant rounded-xl text-xs text-on-surface focus:outline-none w-48 sm:w-64"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 bg-surface-container-low border border-outline-variant rounded-xl text-xs text-on-surface focus:outline-none"
          >
            <option value="ALL">All Statuses ({workers.length})</option>
            <option value="ACTIVE">Active ({workers.filter(w => w.status === 'Active').length})</option>
            <option value="DEACTIVATED">Deactivated ({workers.filter(w => w.status === 'Deactivated').length})</option>
          </select>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">person_add</span>
          <span>Add Employee</span>
        </button>
      </div>

      {/* Employees Table */}
      <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
              <tr>
                <th className="py-3 px-4">Employee ID</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Wage Structure</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {loading ? (
                <tr><td colSpan={6} className="py-8 text-center text-on-surface-variant">Loading workspace employees...</td></tr>
              ) : filteredWorkers.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-on-surface-variant">No employees match current criteria.</td></tr>
              ) : (
                filteredWorkers.map((w) => (
                  <tr key={w.id} className="hover:bg-surface-container-low/50">
                    <td className="py-3 px-4 font-mono font-bold text-purple-700">{w.id}</td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-on-surface">{w.fullName}</div>
                      <div className="text-[10px] text-on-surface-variant">{w.designation || 'Worker'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-on-surface">{w.mobileNumber || '—'}</div>
                      <div className="text-[10px] text-on-surface-variant font-mono">{w.emailAddress || '—'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-medium text-on-surface">{w.paymentType || 'Daily'}</span>
                      <span className="text-[10px] text-on-surface-variant font-mono block">₹{w.salaryAmount}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        w.status === 'Active' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {w.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleViewProfile(w)}
                          title="View Profile & Attendance"
                          className="p-1 hover:bg-surface-container rounded-lg text-purple-600 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-base">visibility</span>
                        </button>
                        <button
                          onClick={() => setEditingWorker({ ...w })}
                          title="Edit Employee"
                          className="p-1 hover:bg-surface-container rounded-lg text-blue-600 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-base">edit</span>
                        </button>
                        <button
                          onClick={() => handleResetPin(w)}
                          title="Reset PIN"
                          className="p-1 hover:bg-surface-container rounded-lg text-amber-600 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-base">lock_reset</span>
                        </button>
                        <button
                          onClick={() => handleResendWelcome(w)}
                          title="Resend Welcome Email"
                          className="p-1 hover:bg-surface-container rounded-lg text-teal-600 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-base">forward_to_inbox</span>
                        </button>
                        <button
                          onClick={() => handleToggleStatus(w)}
                          title={w.status === 'Active' ? 'Deactivate' : 'Activate'}
                          className="p-1 hover:bg-surface-container rounded-lg text-amber-700 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-base">
                            {w.status === 'Active' ? 'block' : 'check_circle'}
                          </span>
                        </button>
                        <button
                          onClick={() => handleDeleteWorker(w)}
                          title="Delete Employee"
                          className="p-1 hover:bg-surface-container rounded-lg text-rose-600 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-base">delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE EMPLOYEE MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface border border-outline-variant rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="font-bold font-serif text-base text-on-surface">Add Employee to {business.name}</h3>
              <button onClick={() => setShowCreateModal(false)} className="p-1 hover:bg-surface-container rounded-lg cursor-pointer">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateEmployee} className="space-y-3 text-xs">
              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. John Doe"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Mobile Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="9876543210"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-mono"
                  />
                </div>
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Email Address</label>
                  <input
                    type="email"
                    placeholder="john@example.com"
                    value={emailAddress}
                    onChange={(e) => setEmailAddress(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Wage Structure</label>
                  <select
                    value={paymentType}
                    onChange={(e) => setPaymentType(e.target.value as any)}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                  >
                    <option value="Daily">Daily Wage</option>
                    <option value="Monthly">Monthly Salary</option>
                  </select>
                </div>
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Rate / Amount (₹)</label>
                  <input
                    type="number"
                    required
                    value={salaryAmount}
                    onChange={(e) => setSalaryAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Designation / Role</label>
                <input
                  type="text"
                  placeholder="e.g. Delivery Driver"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-outline-variant rounded-xl text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-purple-600 text-white font-bold rounded-xl hover:bg-purple-700 cursor-pointer"
                >
                  Create Employee
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT EMPLOYEE MODAL */}
      {editingWorker && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface border border-outline-variant rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="font-bold font-serif text-base text-on-surface">Edit Employee Record</h3>
              <button onClick={() => setEditingWorker(null)} className="p-1 hover:bg-surface-container rounded-lg cursor-pointer">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <form onSubmit={handleUpdateEmployee} className="space-y-3 text-xs">
              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editingWorker.fullName}
                  onChange={(e) => setEditingWorker({ ...editingWorker, fullName: e.target.value })}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none text-on-surface font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Mobile Number</label>
                  <input
                    type="text"
                    value={editingWorker.mobileNumber || ''}
                    onChange={(e) => setEditingWorker({ ...editingWorker, mobileNumber: e.target.value })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none text-on-surface font-mono"
                  />
                </div>
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Email Address</label>
                  <input
                    type="email"
                    value={editingWorker.emailAddress || ''}
                    onChange={(e) => setEditingWorker({ ...editingWorker, emailAddress: e.target.value })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none text-on-surface font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Wage Structure</label>
                  <select
                    value={editingWorker.paymentType}
                    onChange={(e) => setEditingWorker({ ...editingWorker, paymentType: e.target.value as any })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none text-on-surface"
                  >
                    <option value="Daily">Daily Wage</option>
                    <option value="Monthly">Monthly Salary</option>
                  </select>
                </div>
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Rate Amount (₹)</label>
                  <input
                    type="number"
                    value={editingWorker.salaryAmount}
                    onChange={(e) => setEditingWorker({ ...editingWorker, salaryAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none text-on-surface font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Designation</label>
                <input
                  type="text"
                  value={editingWorker.designation || ''}
                  onChange={(e) => setEditingWorker({ ...editingWorker, designation: e.target.value })}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none text-on-surface"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => setEditingWorker(null)}
                  className="px-4 py-2 border border-outline-variant rounded-xl text-on-surface-variant cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-purple-600 text-white font-bold rounded-xl hover:bg-purple-700 cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW PROFILE MODAL */}
      {viewingWorker && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface border border-outline-variant rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <div>
                <h3 className="font-bold font-serif text-base text-on-surface">{viewingWorker.fullName}</h3>
                <span className="font-mono text-xs text-purple-700 font-bold">ID: {viewingWorker.id}</span>
              </div>
              <button onClick={() => setViewingWorker(null)} className="p-1 hover:bg-surface-container rounded-lg cursor-pointer">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><span className="text-on-surface-variant block">Mobile:</span><span className="font-mono font-bold text-on-surface">{viewingWorker.mobileNumber || 'N/A'}</span></div>
              <div><span className="text-on-surface-variant block">Email:</span><span className="font-mono font-bold text-on-surface">{viewingWorker.emailAddress || 'N/A'}</span></div>
              <div><span className="text-on-surface-variant block">Payment Type:</span><span className="font-bold text-on-surface">{viewingWorker.paymentType}</span></div>
              <div><span className="text-on-surface-variant block">Rate:</span><span className="font-mono font-bold text-emerald-700">₹{viewingWorker.salaryAmount}</span></div>
              <div><span className="text-on-surface-variant block">Designation:</span><span className="font-bold text-on-surface">{viewingWorker.designation || 'Worker'}</span></div>
              <div><span className="text-on-surface-variant block">Status:</span><span className="font-bold text-purple-700">{viewingWorker.status}</span></div>
            </div>

            <div className="pt-3 border-t border-outline-variant space-y-2">
              <h4 className="font-bold text-xs text-on-surface">Recent Attendance Logs ({workerAttendance.length})</h4>
              <div className="max-h-40 overflow-y-auto space-y-1 text-[11px]">
                {workerAttendance.length === 0 ? (
                  <p className="text-on-surface-variant py-2">No attendance records logged.</p>
                ) : (
                  workerAttendance.map((att) => (
                    <div key={att.id} className="p-2 bg-surface-container-low rounded-lg flex items-center justify-between font-mono">
                      <span>{att.date}</span>
                      <span>In: {att.checkIn || '—'} | Out: {att.checkOut || '—'}</span>
                      <span className="font-bold text-purple-700">{att.status}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setViewingWorker(null)}
                className="px-4 py-2 border border-outline-variant rounded-xl text-xs font-semibold text-on-surface cursor-pointer"
              >
                Close Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
