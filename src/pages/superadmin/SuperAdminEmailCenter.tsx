import React, { useState } from 'react';
import EmailLogs from '../EmailLogs';
import { superAdminService } from '../../services/superAdminService';

export default function SuperAdminEmailCenter() {
  const [activeTab, setActiveTab] = useState<'delivery-logs' | 'templates' | 'test-email' | 'smtp-status'>('delivery-logs');

  // Test Email Form
  const [testRecipient, setTestRecipient] = useState('');
  const [testSubject, setTestSubject] = useState('Super Admin Gateway Test');
  const [testBody, setTestBody] = useState('This is a test notification sent from the Super Admin Email Gateway.');
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ success: boolean; msg: string } | null>(null);

  // Email Templates
  const [selectedTemplate, setSelectedTemplate] = useState<'welcome' | 'forgot-pin' | 'invitation' | 'payroll' | 'attendance' | 'leave'>('welcome');

  const templates = {
    welcome: {
      title: 'Welcome Email Template',
      subject: 'Welcome to Business & Wages - Workspace Access Activated',
      body: `Hello {{name}},\n\nWelcome to {{workspaceName}}! Your workspace account is activated. Your workspace code is {{workspaceCode}}.\n\nBest regards,\nBusiness & Wages Team`,
    },
    'forgot-pin': {
      title: 'Forgot PIN Reset Template',
      subject: 'Temporary PIN Reset Request - Business & Wages',
      body: `Hello {{name}},\n\nA temporary PIN request was submitted for your workspace {{workspaceCode}}.\nYour temporary PIN is: {{tempPin}}\n\nThis PIN expires in 30 minutes.\n\nBest regards,\nSecurity Team`,
    },
    invitation: {
      title: 'Employee Invitation Template',
      subject: 'You have been invited to join {{workspaceName}}',
      body: `Hello {{name}},\n\nYou have been registered as an employee at {{workspaceName}} (Code: {{workspaceCode}}).\nDownload the app and sign in with your mobile number {{mobile}}.\n\nBest regards,\nManagement`,
    },
    payroll: {
      title: 'Payroll Statement Template',
      subject: 'Payroll Statement Issued for Period {{period}}',
      body: `Hello {{name}},\n\nYour wage payment statement for period {{period}} has been calculated.\nTotal Net Payable: ₹{{netWage}}.\n\nBest regards,\nAccounts Department`,
    },
    attendance: {
      title: 'Attendance Alert Template',
      subject: 'Daily Attendance Report Summary - {{date}}',
      body: `Hello {{name}},\n\nYour attendance status for {{date}} has been recorded as {{status}}.\n\nBest regards,\nHR Department`,
    },
    leave: {
      title: 'Leave Request Status Template',
      subject: 'Leave Request Status Update',
      body: `Hello {{name}},\n\nYour leave request for {{fromDate}} to {{toDate}} has been {{status}}.\n\nBest regards,\nHR Department`,
    },
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testRecipient) return;
    setSending(true);
    setSendResult(null);

    try {
      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: testRecipient,
          subject: testSubject,
          text: testBody,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSendResult({ success: true, msg: `Email sent successfully to ${testRecipient}` });
        superAdminService.logAudit(
          'TEST_EMAIL_SENT',
          `Test email sent to ${testRecipient}`,
          'SYSTEM',
          'Email Gateway'
        );
      } else {
        setSendResult({ success: false, msg: data.error || 'Failed to dispatch test email.' });
      }
    } catch (err: any) {
      setSendResult({ success: false, msg: err.message || 'Error communicating with SMTP server.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-serif text-on-surface">Email Control & Administration</h2>
          <p className="text-xs text-on-surface-variant">
            Centralized email delivery audit, template management, SMTP health, and test gateway tool.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-surface rounded-2xl border border-outline-variant p-2 flex flex-wrap gap-2 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('delivery-logs')}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'delivery-logs'
              ? 'bg-purple-600 text-white font-bold'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          Delivery Audit Logs
        </button>
        <button
          onClick={() => setActiveTab('templates')}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'templates'
              ? 'bg-purple-600 text-white font-bold'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          Email Templates
        </button>
        <button
          onClick={() => setActiveTab('test-email')}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'test-email'
              ? 'bg-purple-600 text-white font-bold'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          Send Test Email
        </button>
        <button
          onClick={() => setActiveTab('smtp-status')}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'smtp-status'
              ? 'bg-purple-600 text-white font-bold'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          SMTP Status & Health
        </button>
      </div>

      {/* Tab Panels */}
      {activeTab === 'delivery-logs' && (
        <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
          <EmailLogs />
        </div>
      )}

      {activeTab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Template Selector */}
          <div className="bg-surface p-4 rounded-2xl border border-outline-variant shadow-xs space-y-2">
            <h3 className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-2">System Templates</h3>
            {(['welcome', 'forgot-pin', 'invitation', 'payroll', 'attendance', 'leave'] as const).map((key) => (
              <button
                key={key}
                onClick={() => setSelectedTemplate(key)}
                className={`w-full text-left p-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center justify-between ${
                  selectedTemplate === key
                    ? 'bg-purple-600 text-white'
                    : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                }`}
              >
                <span>{templates[key].title}</span>
                <span className="material-symbols-outlined text-sm">chevron_right</span>
              </button>
            ))}
          </div>

          {/* Template Preview/Editor */}
          <div className="md:col-span-2 bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
            <div className="border-b border-outline-variant pb-3">
              <h3 className="text-base font-bold font-serif text-on-surface">{templates[selectedTemplate].title}</h3>
              <p className="text-xs text-on-surface-variant">Default email formatting and variable placement.</p>
            </div>

            <div className="space-y-3 text-xs sm:text-sm">
              <div>
                <label className="text-xs font-bold text-on-surface-variant block mb-1">Subject Line Template</label>
                <input
                  type="text"
                  readOnly
                  value={templates[selectedTemplate].subject}
                  className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl font-mono text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-on-surface-variant block mb-1">Email Body Pattern</label>
                <textarea
                  readOnly
                  rows={8}
                  value={templates[selectedTemplate].body}
                  className="w-full p-3 bg-surface-container-low border border-outline-variant rounded-xl font-mono text-xs leading-relaxed"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'test-email' && (
        <div className="max-w-xl mx-auto bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
          <div className="border-b border-outline-variant pb-3 flex items-center gap-2">
            <span className="material-symbols-outlined text-purple-600 text-2xl">mark_email_read</span>
            <div>
              <h3 className="text-base font-bold font-serif text-on-surface">Dispatch Test Email</h3>
              <p className="text-xs text-on-surface-variant">Verify backend SMTP connectivity and delivery speeds.</p>
            </div>
          </div>

          <form onSubmit={handleSendTestEmail} className="space-y-3 text-xs sm:text-sm">
            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">Recipient Email Address</label>
              <input
                type="email"
                required
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="e.g. recipient@example.com"
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">Subject Line</label>
              <input
                type="text"
                required
                value={testSubject}
                onChange={(e) => setTestSubject(e.target.value)}
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">Email Body Text</label>
              <textarea
                rows={4}
                required
                value={testBody}
                onChange={(e) => setTestBody(e.target.value)}
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              />
            </div>

            {sendResult && (
              <div
                className={`p-3 rounded-xl border text-xs font-medium ${
                  sendResult.success
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {sendResult.msg}
              </div>
            )}

            <button
              type="submit"
              disabled={sending}
              className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {sending ? (
                <>
                  <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                  <span>Sending Email via Gateway...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-sm">send</span>
                  <span>Dispatch Test Email</span>
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {activeTab === 'smtp-status' && (
        <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
          <h3 className="text-base font-bold font-serif text-on-surface">SMTP Gateway Configuration & Status</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 bg-surface-container-low rounded-xl space-y-1">
              <span className="text-on-surface-variant block">SMTP Host</span>
              <span className="font-mono font-bold text-on-surface">smtp.gmail.com:587</span>
            </div>

            <div className="p-4 bg-surface-container-low rounded-xl space-y-1">
              <span className="text-on-surface-variant block">Outbound Account</span>
              <span className="font-mono font-bold text-on-surface">business.wages@gmail.com</span>
            </div>

            <div className="p-4 bg-surface-container-low rounded-xl space-y-1">
              <span className="text-on-surface-variant block">Auto Retry Queue</span>
              <span className="font-bold text-emerald-600">Active (Max 3 Retries)</span>
            </div>

            <div className="p-4 bg-surface-container-low rounded-xl space-y-1">
              <span className="text-on-surface-variant block">Development Override Filter</span>
              <span className="font-bold text-purple-700">Disabled (Real Delivery Active)</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
