import React, { useState } from 'react';
import { Business } from '../../types';
import { businessService } from '../../services/businessService';
import { superAdminService } from '../../services/superAdminService';

interface Props {
  business: Business;
  superAdminEmail: string;
  onRefresh: () => void;
}

export default function BusinessManagementSettings({ business, superAdminEmail, onRefresh }: Props) {
  const [formData, setFormData] = useState<Partial<Business>>({
    name: business.name,
    businessType: business.businessType || 'General',
    address: business.address || '',
    city: business.city || '',
    state: business.state || '',
    postalCode: business.postalCode || '',
    maxShiftDuration: business.maxShiftDuration || 12,
    autoCheckoutHours: business.autoCheckoutHours || 14,
    payrollCycle: business.payrollCycle || 'Monthly',
    defaultPaymentType: business.defaultPaymentType || 'Daily'
  });

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      await businessService.updateBusiness(business.code, formData);

      superAdminService.logAudit(
        'BUSINESS_SETTINGS_UPDATED',
        `Updated settings for business ${business.name} (${business.code})`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { oldValue: JSON.stringify(business), newValue: JSON.stringify(formData) }
      );

      setMessage({ type: 'success', text: 'Business configuration saved successfully!' });
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to update business configuration.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl bg-surface p-6 rounded-2xl border border-outline-variant space-y-6 shadow-xs">
      <div className="border-b border-outline-variant pb-3">
        <h3 className="font-bold font-serif text-base text-on-surface">Business Configuration & Settings</h3>
        <p className="text-xs text-on-surface-variant">
          Super Admin overrides for operational parameters of <span className="font-bold text-on-surface">{business.name}</span>.
        </p>
      </div>

      {message && (
        <div className={`p-4 rounded-xl border flex items-center justify-between text-xs font-semibold ${
          message.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)}><span className="material-symbols-outlined text-sm">close</span></button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-on-surface-variant font-semibold mb-1">Business Name</label>
            <input
              type="text"
              required
              value={formData.name || ''}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-semibold"
            />
          </div>
          <div>
            <label className="block text-on-surface-variant font-semibold mb-1">Industry / Category</label>
            <input
              type="text"
              value={formData.businessType || ''}
              onChange={(e) => setFormData({ ...formData, businessType: e.target.value })}
              className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-on-surface-variant font-semibold mb-1">City</label>
            <input
              type="text"
              value={formData.city || ''}
              onChange={(e) => setFormData({ ...formData, city: e.target.value })}
              className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
            />
          </div>
          <div>
            <label className="block text-on-surface-variant font-semibold mb-1">State</label>
            <input
              type="text"
              value={formData.state || ''}
              onChange={(e) => setFormData({ ...formData, state: e.target.value })}
              className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
            />
          </div>
          <div>
            <label className="block text-on-surface-variant font-semibold mb-1">Postal Code</label>
            <input
              type="text"
              value={formData.postalCode || ''}
              onChange={(e) => setFormData({ ...formData, postalCode: e.target.value })}
              className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-mono"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-outline-variant space-y-3">
          <h4 className="font-bold text-xs text-on-surface">Shift & Attendance Rules</h4>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-on-surface-variant font-semibold mb-1">Max Shift Duration (Hours)</label>
              <input
                type="number"
                min="1"
                max="24"
                value={formData.maxShiftDuration || 12}
                onChange={(e) => setFormData({ ...formData, maxShiftDuration: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-mono"
              />
            </div>
            <div>
              <label className="block text-on-surface-variant font-semibold mb-1">Auto-Checkout Cutoff (Hours)</label>
              <input
                type="number"
                min="1"
                max="24"
                value={formData.autoCheckoutHours || 14}
                onChange={(e) => setFormData({ ...formData, autoCheckoutHours: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-mono"
              />
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-outline-variant space-y-3">
          <h4 className="font-bold text-xs text-on-surface">Payroll & Wage Defaults</h4>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-on-surface-variant font-semibold mb-1">Default Payroll Cycle</label>
              <select
                value={formData.payrollCycle || 'Monthly'}
                onChange={(e) => setFormData({ ...formData, payrollCycle: e.target.value as any })}
                className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
              >
                <option value="Monthly">Monthly</option>
                <option value="Bi-weekly">Bi-weekly</option>
                <option value="Weekly">Weekly</option>
              </select>
            </div>
            <div>
              <label className="block text-on-surface-variant font-semibold mb-1">Default Worker Wage Type</label>
              <select
                value={formData.defaultPaymentType || 'Daily'}
                onChange={(e) => setFormData({ ...formData, defaultPaymentType: e.target.value as any })}
                className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
              >
                <option value="Daily">Daily Wage</option>
                <option value="Monthly">Monthly Salary</option>
              </select>
            </div>
          </div>
        </div>

        <div className="pt-4 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Business Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
