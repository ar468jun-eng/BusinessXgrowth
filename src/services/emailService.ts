import { getLocalData, setLocalData } from './supabaseClient';

export interface EmailLog {
  id: string;
  to: string;
  subject: string;
  body: string;
  sentAt: string;
  status: 'Delivered' | 'Failed' | 'Simulated';
  error?: string;
}

export const emailService = {
  // Get all sent emails logs (removed for security)
  getSentEmailsLog(): EmailLog[] {
    return [];
  },

  // Clear emails logs
  clearSentEmailsLog(): void {
    // no-op
  },

  // Log an email transmission (no-op for security / compliance)
  logEmail(to: string, subject: string, body: string, status: 'Delivered' | 'Failed' | 'Simulated', error?: string): void {
    console.log(`[Email Audit Log (No-op)] to: ${to}, subject: ${subject}, status: ${status}${error ? `, error: ${error}` : ''}`);
  },

  /**
   * Helper to perform POST fetch requests with timeout handling.
   */
  async _postToApi(endpoint: string, data: any, timeoutMs: number = 8000): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    let url = endpoint;
    if (typeof window === 'undefined' && endpoint.startsWith('/')) {
      url = `http://localhost:3000${endpoint}`;
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(data),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errorMsg = errorData.error || `HTTP error ${response.status}`;
        return { success: false, mode: 'real', error: errorMsg };
      }

      const result = await response.json();
      return {
        success: true,
        mode: result.mode === 'simulated' ? 'simulated' : 'real'
      };
    } catch (err: any) {
      clearTimeout(timeoutId);
      const errorMsg = err.name === 'AbortError' ? 'Connection timed out' : (err.message || 'Network error / backend offline');
      return { success: false, mode: 'real', error: errorMsg };
    }
  },

  // 1. Welcome Email (Owners)
  async sendWelcomeEmail(ownerName: string, businessName: string, email: string, mobile: string): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    const subject = 'Welcome to Business & Wages';

    const result = await this._postToApi('/api/email/welcome-owner', {
      ownerName,
      businessName,
      email,
      mobile
    });

    if (result.success) {
      this.logEmail(
        email,
        subject,
        `Dear ${ownerName},\n\nWelcome email dispatched for your business ${businessName}.`,
        result.mode === 'simulated' ? 'Simulated' : 'Delivered'
      );
    } else {
      this.logEmail(email, subject, `[Owner Welcome Email Failed: ${result.error}]`, 'Failed', result.error);
    }

    return result;
  },

  // Backwards compatibility forwarder
  async sendOwnerWelcomeEmail(ownerName: string, businessName: string, email: string, mobile: string): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    return this.sendWelcomeEmail(ownerName, businessName, email, mobile);
  },

  // 2. Temporary PIN Reset Email
  async sendTemporaryPinEmail(email: string, name: string, tempPin: string): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    const subject = 'Business & Wages – Temporary Login PIN';
    const result = await this._postToApi('/api/email/send-temporary-pin', {
      email,
      name,
      tempPin
    });

    if (result.success) {
      this.logEmail(
        email,
        subject,
        '[Temporary PIN email submitted to SMTP]',
        result.mode === 'simulated' ? 'Simulated' : 'Delivered'
      );
    } else {
      this.logEmail(email, subject, `[Temporary PIN Email Failed: ${result.error}]`, 'Failed', result.error);
    }

    return result;
  },

  async sendForgotPasswordEmail(email: string, name: string, tempPinOrUrl: string, isOwner: boolean): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    if (!/^\d{6}$/.test(tempPinOrUrl)) {
      return { success: false, mode: 'real', error: 'A valid 6-digit temporary PIN is required.' };
    }
    return this.sendTemporaryPinEmail(email, name, tempPinOrUrl);
  },

  // 3. Password Changed Confirmation
  async sendPasswordChangedEmail(email: string, name: string, role: string): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    const subject = 'Security Notification: Password Changed';
    const result = await this._postToApi('/api/email/password-changed', {
      email,
      name,
      role
    });

    if (result.success) {
      this.logEmail(
        email,
        subject,
        `Dear ${name},\n\nYour security password was updated successfully.`,
        result.mode === 'simulated' ? 'Simulated' : 'Delivered'
      );
    } else {
      this.logEmail(email, subject, `[Password Changed Notification Failed: ${result.error}]`, 'Failed', result.error);
    }

    return result;
  },

  // 4. Email Address Changed Notification
  async sendEmailChangedNotification(oldEmail: string, newEmail: string, name: string): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    const subject = 'Security Notification: Login Email Changed';
    const result = await this._postToApi('/api/email/email-changed', {
      oldEmail,
      newEmail,
      name
    });

    if (result.success) {
      this.logEmail(
        newEmail,
        subject,
        `Dear ${name},\n\nLogin email changed from ${oldEmail} to ${newEmail}. Notifications dispatched to both addresses.`,
        result.mode === 'simulated' ? 'Simulated' : 'Delivered'
      );
    } else {
      this.logEmail(newEmail, subject, `[Email Changed Notification Failed: ${result.error}]`, 'Failed', result.error);
    }

    return result;
  },

  // 5. Employee Onboarding / Welcome / Invitation Email
  async sendEmployeeInvitation(
    employeeName: string,
    businessName: string,
    email: string,
    mobile: string,
    temporaryPassword: string,
    ownerEmail: string = '',
    formEmployeeEmail: string = '',
    employeeId: string = ''
  ): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    if (!temporaryPassword) {
      return { success: false, mode: 'real', error: 'Temporary password is required for employee invitation.' };
    }
    const subject = `Welcome to ${businessName} - Employee Onboarding`;
    const targetEmail = email;

    const result = await this._postToApi('/api/email/employee-invitation', {
      employeeName,
      businessName,
      email: targetEmail,
      mobile,
      temporaryPassword,
      ownerEmail,
      formEmployeeEmail,
      employeeId
    });

    if (result.success) {
      this.logEmail(
        targetEmail,
        subject,
        `Dear ${employeeName},\n\nYou are invited to join ${businessName} workspace.`,
        result.mode === 'simulated' ? 'Simulated' : 'Delivered'
      );
    } else {
      this.logEmail(targetEmail, subject, `[Employee Onboarding Email Failed: ${result.error}]`, 'Failed', result.error);
    }

    return result;
  },

  // Backwards compatibility forwarder
  async sendEmployeeWelcomeEmail(
    employeeName: string,
    businessName: string,
    email: string,
    mobile: string,
    temporaryPassword: string,
    ownerEmail: string = '',
    formEmployeeEmail: string = '',
    employeeId: string = ''
  ): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    return this.sendEmployeeInvitation(employeeName, businessName, email, mobile, temporaryPassword, ownerEmail, formEmployeeEmail, employeeId);
  },

  // 6. Employee Password / PIN Reset
  async sendEmployeePasswordReset(employeeName: string, email: string, resetUrl: string): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    const subject = 'Employee Passcode Reset Request';
    const result = await this._postToApi('/api/email/employee-password-reset', {
      employeeName,
      email,
      resetUrl
    });

    if (result.success) {
      this.logEmail(
        email,
        subject,
        `Dear ${employeeName},\n\nClick here to reset your 6-digit passcode: ${resetUrl}`,
        result.mode === 'simulated' ? 'Simulated' : 'Delivered'
      );
    } else {
      this.logEmail(email, subject, `[Employee Password Reset Failed: ${result.error}]`, 'Failed', result.error);
    }

    return result;
  },

  // 7. Business Notifications System
  async sendBusinessNotification(recipient: string, name: string, type: string, details: any): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    const subject = `Business Notice - ${type}`;
    const result = await this._postToApi('/api/email/business-notification', {
      recipient,
      name,
      type,
      details
    });

    if (result.success) {
      this.logEmail(
        recipient,
        subject,
        `Notification of type "${type}" sent successfully to ${name}.`,
        result.mode === 'simulated' ? 'Simulated' : 'Delivered'
      );
    } else {
      this.logEmail(recipient, subject, `[Business Notification Failed: ${result.error}]`, 'Failed', result.error);
    }

    return result;
  },

  // 8. Test Email
  async sendTestEmail(toEmail: string): Promise<{ success: boolean; mode: 'real' | 'simulated'; error?: string }> {
    const subject = 'Centralized Email System - Gmail SMTP Test';
    const result = await this._postToApi('/api/email/test-email', {
      toEmail
    });

    if (result.success) {
      this.logEmail(
        toEmail,
        subject,
        `Gmail SMTP test verification email dispatched successfully.`,
        result.mode === 'simulated' ? 'Simulated' : 'Delivered'
      );
    } else {
      this.logEmail(toEmail, subject, `[Gmail SMTP test verification email failed: ${result.error}]`, 'Failed', result.error);
    }

    return result;
  }
};

export default emailService;
