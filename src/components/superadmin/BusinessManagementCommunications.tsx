import React, { useState, useEffect } from 'react';
import { Business, AppNotification, Worker } from '../../types';
import { notificationService } from '../../services/notificationService';
import { employeeService } from '../../services/employeeService';
import { superAdminService } from '../../services/superAdminService';

interface Props {
  business: Business;
  superAdminEmail: string;
  onRefresh: () => void;
}

export default function BusinessManagementCommunications({ business, superAdminEmail, onRefresh }: Props) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);

  // New Notification Form
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [targetWorkerId, setTargetWorkerId] = useState<string>('ALL');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadCommunications = async () => {
    setLoading(true);
    try {
      const history = await notificationService.getNotificationHistory(business.code);
      setNotifications(history);

      const wList = await employeeService.getByBusiness(business.code);
      setWorkers(wList.filter(w => w.status === 'Active'));
    } catch (err) {
      console.error('Error loading communications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCommunications();
  }, [business.code]);

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifMessage.trim()) {
      setMessage({ type: 'error', text: 'Title and message body are required.' });
      return;
    }

    try {
      if (targetWorkerId === 'ALL') {
        await notificationService.sendBroadcastNotification({
          businessCode: business.code,
          activeWorkers: workers.map(w => ({ id: w.id, fullName: w.fullName })),
          title: notifTitle.trim(),
          message: notifMessage.trim(),
          createdBy: `Super Admin (${superAdminEmail})`
        });

        superAdminService.logAudit(
          'BROADCAST_SENT',
          `Sent broadcast notification "${notifTitle}" to all ${workers.length} active workers in ${business.code}`,
          business.code,
          business.name,
          superAdminEmail,
          'SUCCESS',
          { newValue: JSON.stringify({ title: notifTitle, recipients: workers.length }) }
        );

        setMessage({ type: 'success', text: `Broadcast notification dispatched to all ${workers.length} active employees.` });
      } else {
        const targetWorker = workers.find(w => w.id === targetWorkerId);
        await notificationService.sendNotificationToWorker({
          businessCode: business.code,
          workerId: targetWorkerId,
          workerName: targetWorker?.fullName || 'Employee',
          title: notifTitle.trim(),
          message: notifMessage.trim(),
          createdBy: `Super Admin (${superAdminEmail})`
        });

        superAdminService.logAudit(
          'NOTIFICATION_SENT_DIRECT',
          `Sent direct notification "${notifTitle}" to worker ${targetWorker?.fullName} (${targetWorkerId})`,
          business.code,
          business.name,
          superAdminEmail,
          'SUCCESS',
          { employeeId: targetWorkerId, newValue: JSON.stringify({ title: notifTitle, message: notifMessage }) }
        );

        setMessage({ type: 'success', text: `Notification sent directly to ${targetWorker?.fullName}.` });
      }

      setShowNotificationModal(false);
      setNotifTitle('');
      setNotifMessage('');
      loadCommunications();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to dispatch notification.' });
    }
  };

  const handleDeleteNotification = async (id: string, title: string) => {
    if (!window.confirm(`Delete notification "${title}"?`)) return;
    try {
      await notificationService.deleteNotification(id);

      superAdminService.logAudit(
        'NOTIFICATION_DELETED',
        `Deleted notification ID ${id} ("${title}") from ${business.code}`,
        business.code,
        business.name,
        superAdminEmail,
        'WARNING'
      );

      setMessage({ type: 'success', text: 'Notification deleted.' });
      loadCommunications();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to delete notification.' });
    }
  };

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

      {/* Control Header */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-surface p-4 rounded-2xl border border-outline-variant">
        <div>
          <h3 className="font-bold font-serif text-base text-on-surface">Broadcast & Worker Communications</h3>
          <p className="text-xs text-on-surface-variant">Send push alerts and system messages directly to workspace users.</p>
        </div>
        <button
          onClick={() => setShowNotificationModal(true)}
          className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">campaign</span>
          <span>Send Message / Alert</span>
        </button>
      </div>

      {/* Communications History Table */}
      <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
        <div className="p-4 bg-surface-container-low border-b border-outline-variant flex items-center justify-between font-bold text-xs text-on-surface">
          <span>Dispatched Notifications Log ({notifications.length})</span>
          <button onClick={loadCommunications} className="p-1 hover:bg-surface-container rounded-lg cursor-pointer">
            <span className="material-symbols-outlined text-base">refresh</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
              <tr>
                <th className="py-3 px-4">Title</th>
                <th className="py-3 px-4">Recipient</th>
                <th className="py-3 px-4">Message Body</th>
                <th className="py-3 px-4">Created By</th>
                <th className="py-3 px-4">Sent Time</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {loading ? (
                <tr><td colSpan={6} className="py-8 text-center text-on-surface-variant">Loading notification history...</td></tr>
              ) : notifications.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-on-surface-variant">No notification history for this business.</td></tr>
              ) : (
                notifications.map((n) => (
                  <tr key={n.id} className="hover:bg-surface-container-low/50">
                    <td className="py-3 px-4 font-bold text-on-surface">{n.title}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        n.recipientType === 'broadcast' ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                      }`}>
                        {n.recipientName || n.recipientType || n.userRole}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-on-surface-variant max-w-xs truncate">{n.message}</td>
                    <td className="py-3 px-4 text-on-surface text-[11px] font-medium">{n.createdBy || 'System'}</td>
                    <td className="py-3 px-4 font-mono text-on-surface-variant text-[11px]">{new Date(n.createdAt).toLocaleString()}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => handleDeleteNotification(n.id, n.title)}
                        className="p-1 text-rose-600 hover:bg-surface-container rounded-lg cursor-pointer"
                        title="Delete notification"
                      >
                        <span className="material-symbols-outlined text-base">delete</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* DISPATCH NOTIFICATION MODAL */}
      {showNotificationModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface border border-outline-variant rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="font-bold font-serif text-base text-on-surface">Send Communication / Alert</h3>
              <button onClick={() => setShowNotificationModal(false)} className="p-1 hover:bg-surface-container rounded-lg cursor-pointer">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <form onSubmit={handleSendNotification} className="space-y-3 text-xs">
              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Target Audience</label>
                <select
                  value={targetWorkerId}
                  onChange={(e) => setTargetWorkerId(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                >
                  <option value="ALL">📢 Broadcast to All Active Employees ({workers.length})</option>
                  {workers.map(w => (
                    <option key={w.id} value={w.id}>👤 {w.fullName} ({w.id})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Alert Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Schedule Change Notice"
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                />
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Message Body *</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Write message content here..."
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => setShowNotificationModal(false)}
                  className="px-4 py-2 border border-outline-variant rounded-xl text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-purple-600 text-white font-bold rounded-xl hover:bg-purple-700 cursor-pointer"
                >
                  Dispatch Message
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
