import { emailService } from './emailService';

export interface InvitationDetails {
  businessName: string;
  businessCode: string;
  workerName: string;
  workerId: string;
  emailAddress: string;
  temporaryPin: string;
  invitationToken: string;
  registrationLink: string;
  appDownloadLink: string;
  formattedMessage: string;
}

export const invitationService = {
  /**
   * Generates a unique secure invitation token
   */
  generateToken(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let token = 'INV-';
    for (let i = 0; i < 16; i++) {
      token += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return token;
  },

  /**
   * Prepares the complete invitation details
   */
  prepareInvitation(
    businessName: string,
    businessCode: string,
    workerName: string,
    workerId: string,
    emailAddress: string,
    temporaryPin: string,
    invitationToken: string
  ): InvitationDetails {
    const origin = 'https://business-wages.ai.studio';
    const registrationLink = `${origin}/#/activate-account?email=${encodeURIComponent(emailAddress)}`;
    const appDownloadLink = `https://play.google.com/store/apps/details?id=com.businesswages.app`; // Placeholder

    const formattedMessage = `Hello ${workerName},

You have been invited to join ${businessName} on the Business & Wages Professional Suite!

Your employer has created a workspace account for you. Please use the credentials below to log in and access your portal:

🏢 Business Name: ${businessName}
👤 Employee Name: ${workerName}
👤 Employee ID: ${workerId}
📧 Registered Email Address: ${emailAddress}
🔑 Temporary 6-Digit PIN: ${temporaryPin}

🔗 Activation Link (Placeholder):
${registrationLink}

📱 App Download Link (Placeholder):
${appDownloadLink}

🏢 Business Code (For Reference): ${businessCode}

For your security, you will be required to change your temporary PIN upon your first login.

Best regards,
The ${businessName} Team`;

    return {
      businessName,
      businessCode,
      workerName,
      workerId,
      emailAddress,
      temporaryPin,
      invitationToken,
      registrationLink,
      appDownloadLink,
      formattedMessage
    };
  },

  /**
   * Centralized Gmail SMTP invitation email dispatcher.
   */
  async sendInvitationByEmail(email: string, details: InvitationDetails): Promise<{ success: boolean; message: string }> {
    console.log(`[InvitationService] Dispatching invitation by email to ${email}`);
    try {
      const res = await emailService.sendEmployeeInvitation(
        details.workerName,
        details.businessName,
        email,
        '', // mobile optional
        details.temporaryPin,
        '',
        '',
        details.workerId
      );
      if (res.success) {
        return {
          success: true,
          message: `Invitation email successfully sent using Gmail SMTP (Mode: ${res.mode}).`
        };
      } else {
        return {
          success: false,
          message: res.error || 'Failed to dispatch email via Gmail SMTP.'
        };
      }
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Error occurred while sending email.'
      };
    }
  }
};

// Export upperCamelCase for backwards compatibility
export const InvitationService = invitationService;
export default invitationService;
