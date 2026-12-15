import React, { useState } from 'react';
import { superAdminService } from '../../services/superAdminService';
import { useAuth } from '../../providers/AuthProvider';

export default function SuperAdminCommunications() {
  const { user } = useAuth();
  const [targetGroup, setTargetGroup] = useState<'ALL_OWNERS' | 'ALL_WORKERS' | 'EVERYONE'>('EVERYONE');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<'NORMAL' | 'URGENT'>('NORMAL');
  const [dispatched, setDispatched] = useState(false);

  const [announcements, setAnnouncements] = useState([
    {
      id: 'ann-1',
      title: 'Scheduled System Maintenance Notice',
      message: 'The Business & Wages platform will undergo a brief 5-minute database optimization window tonight at 02:00 AM IST.',
      target: 'EVERYONE',
      priority: 'NORMAL',
      timestamp: new Date(Date.now() - 86400000 * 2).toLocaleDateString(),
    },
    {
      id: 'ann-2',
      title: 'New Payroll Export Feature Available',
      message: 'Business Owners can now export monthly payroll statements in PDF format directly from the Admin Dashboard.',
      target: 'ALL_OWNERS',
      priority: 'NORMAL',
      timestamp: new Date(Date.now() - 86400000 * 5).toLocaleDateString(),
    },
  ]);

  const handleDispatchAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !message) return;

    const newAnn = {
      id: `ann-${Date.now()}`,
      title,
      message,
      target: targetGroup,
      priority,
      timestamp: new Date().toLocaleDateString(),
    };

    setAnnouncements([newAnn, ...announcements]);
    superAdminService.logAudit(
      'SYSTEM_BROADCAST_DISPATCHED',
      `Broadcast "${title}" targeted to ${targetGroup}`,
      'SYSTEM',
      'Communications Center',
      user?.email || 'Super Admin'
    );

    setTitle('');
    setMessage('');
    setDispatched(true);
    setTimeout(() => setDispatched(false), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold font-serif text-on-surface">Platform Communications</h2>
        <p className="text-xs text-on-surface-variant">
          Broadcast system-wide notices, platform updates, and urgent alerts to owners and employees.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Broadcast Creator Form */}
        <div className="lg:col-span-1 bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
          <div className="border-b border-outline-variant pb-3 flex items-center gap-2">
            <span className="material-symbols-outlined text-purple-600 text-2xl">campaign</span>
            <h3 className="text-base font-bold font-serif text-on-surface">New System Announcement</h3>
          </div>

          <form onSubmit={handleDispatchAnnouncement} className="space-y-3 text-xs sm:text-sm">
            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">Target Audience</label>
              <select
                value={targetGroup}
                onChange={(e: any) => setTargetGroup(e.target.value)}
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              >
                <option value="EVERYONE">Everyone (Owners + Employees)</option>
                <option value="ALL_OWNERS">Business Owners Only</option>
                <option value="ALL_WORKERS">Employees / Workers Only</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">Notice Priority</label>
              <select
                value={priority}
                onChange={(e: any) => setPriority(e.target.value)}
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              >
                <option value="NORMAL">Normal Announcement</option>
                <option value="URGENT">Urgent Alert (High Priority Banner)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">Headline Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Scheduled System Update"
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">Announcement Message</label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write the message text..."
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              />
            </div>

            {dispatched && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl">
                Broadcast announcement dispatched successfully!
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-sm">send</span>
              <span>Dispatch Broadcast Notice</span>
            </button>
          </form>
        </div>

        {/* Broadcast History */}
        <div className="lg:col-span-2 bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
          <h3 className="text-base font-bold font-serif text-on-surface">Recent Platform Broadcasts</h3>

          <div className="space-y-3">
            {announcements.map((ann) => (
              <div
                key={ann.id}
                className="p-4 rounded-xl border border-outline-variant bg-surface-container-low space-y-2 text-xs sm:text-sm"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        ann.priority === 'URGENT'
                          ? 'bg-rose-100 text-rose-800 border-rose-200'
                          : 'bg-purple-100 text-purple-800 border-purple-200'
                      }`}
                    >
                      {ann.priority}
                    </span>
                    <span className="font-bold text-on-surface">{ann.title}</span>
                  </div>
                  <span className="text-xs text-on-surface-variant font-mono">{ann.timestamp}</span>
                </div>

                <p className="text-on-surface-variant leading-relaxed">{ann.message}</p>

                <div className="text-[11px] text-purple-700 font-semibold">
                  Audience: {ann.target}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
