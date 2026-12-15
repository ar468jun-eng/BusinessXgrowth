import React, { useState } from 'react';
import { Business } from '../../types';
import { businessService } from '../../services/businessService';
import { emailService } from '../../services/emailService';
import { superAdminService } from '../../services/superAdminService';

interface Props {
  business: Business;
  superAdminEmail: string;
  onRefresh: () => void;
}

export default function BusinessManagementOwner({ business, superAdminEmail, onRefresh }: Props) {
  const [ownerName, setOwnerName] = useState(business.ownerName || '');
  const [ownerEmail, setOwnerEmail] = useState(business.ownerEmail || business.email || '');
  const [ownerMobile, setOwnerMobile] = useState(business.ownerMobile || business.mobile || '');

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleUpdateOwnerDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      await businessService.updateBusiness(business.code, {
        ownerName: ownerName.trim(),
        ownerEmail: ownerEmail.trim(),
        ownerMobile: ownerMobile.trim(),
        email: ownerEmail.trim(),
        mobile: ownerMobile.trim()
      });

      superAdminService.logAudit(
        'BUSINESS_OWNER_UPDATED',
        `Updated owner details for business ${business.code}: ${ownerName} (${ownerEmail})`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { oldValue: JSON.stringify({ name: business.ownerName, email: business.ownerEmail, mobile: business.mobile }), newValue: JSON.stringify({ ownerName, ownerEmail, ownerMobile }) }
      );

      setMessage({ type: 'success', text: 'Business Owner details updated successfully!' });
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to update owner details.' });
    } finally {
      setSaving(false);
    }
  };

  const handleResetOwnerPin = async () => {
    const tempPin = Math.floor(100000 + Math.random() * 900000).toString();
    try {
      await businessService.updateBusiness(business.code, {
        temporaryPin: tempPin,
        pinStatus: 'Temporary'
      });

      superAdminService.logAudit(
        'OWNER_PIN_RESET',
        `Reset login PIN for business owner ${business.ownerName} (${business.code})`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { newValue: tempPin }
      );

      const targetEmail = business.ownerEmail || business.email;
      if (targetEmail) {
        await emailService.sendTemporaryPinEmail(targetEmail, business.ownerName || 'Business Owner', tempPin);
      }

      setMessage({ type: 'success', text: `Owner PIN reset successfully. Temporary PIN: ${tempPin}` });
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to reset owner PIN.' });
    }
  };

  const handleResendOwnerWelcome = async () => {
    const targetEmail = business.ownerEmail || business.email;
    if (!targetEmail) {
      setMessage({ type: 'error', text: 'Business owner email address is missing.' });
      return;
    }

    try {
      await emailService.sendWelcomeEmail(
        business.ownerName || 'Business Owner',
        business.name,
        targetEmail,
        business.ownerMobile || business.mobile || ''
      );

      superAdminService.logAudit(
        'OWNER_WELCOME_RESENT',
        `Resent onboarding welcome email to owner ${targetEmail}`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS'
      );

      setMessage({ type: 'success', text: `Welcome email resent to ${targetEmail}.` });
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to resend welcome email.' });
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      {message && (
        <div className={`p-4 rounded-xl border flex items-center justify-between text-xs font-semibold ${
          message.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)}><span className="material-symbols-outlined text-sm">close</span></button>
        </div>
      )}

      {/* Owner Profile Panel */}
      <div className="bg-surface p-6 rounded-2xl border border-outline-variant space-y-6 shadow-xs">
        <div className="border-b border-outline-variant pb-3 flex items-center justify-between">
          <div>
            <h3 className="font-bold font-serif text-base text-on-surface">Business Owner Profile</h3>
            <p className="text-xs text-on-surface-variant">View and edit ownership details for {business.name}.</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleResetOwnerPin}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">lock_reset</span>
              <span>Reset Owner PIN</span>
            </button>
            <button
              onClick={handleResendOwnerWelcome}
              className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">forward_to_inbox</span>
              <span>Resend Welcome</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleUpdateOwnerDetails} className="space-y-4 text-xs">
          <div>
            <label className="block text-on-surface-variant font-semibold mb-1">Owner Full Name *</label>
            <input
              type="text"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-on-surface-variant font-semibold mb-1">Owner Email Address *</label>
              <input
                type="email"
                required
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-on-surface"
              />
            </div>
            <div>
              <label className="block text-on-surface-variant font-semibold mb-1">Owner Mobile Number</label>
              <input
                type="text"
                value={ownerMobile}
                onChange={(e) => setOwnerMobile(e.target.value)}
                className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-on-surface"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-outline-variant grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-on-surface-variant block font-semibold mb-1">Account Creation Date</span>
              <span className="font-mono text-on-surface font-bold">{business.createdAt || business.joiningDate || 'N/A'}</span>
            </div>
            <div>
              <span className="text-on-surface-variant block font-semibold mb-1">PIN Status</span>
              <span className="font-mono text-purple-700 font-bold">{business.pinStatus || 'Permanent'}</span>
            </div>
          </div>

          <div className="pt-4 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              {saving ? 'Updating...' : 'Save Owner Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
