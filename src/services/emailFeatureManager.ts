/**
 * Centralized Email Feature Manager
 * Controls all outbound email behavior throughout the Business & Wages application.
 */
export const EmailFeatureManager = {
  EMAIL_ENABLED: true, // Default to true when SMTP credentials are present

  /**
   * Checks if outbound email delivery is enabled.
   */
  isEmailEnabled(): boolean {
    // Check Node.js process.env first (server-side environment)
    if (typeof process !== 'undefined' && process.env) {
      if (process.env.EMAIL_ENABLED === 'false') {
        return false;
      }
      if (process.env.EMAIL_ENABLED === 'true') {
        return true;
      }
    }
    
    // Check Vite / client-side env via import.meta.env
    try {
      // @ts-ignore
      const metaEnv = import.meta.env;
      if (metaEnv) {
        if (metaEnv.VITE_EMAIL_ENABLED === 'false') {
          return false;
        }
        if (metaEnv.VITE_EMAIL_ENABLED === 'true') {
          return true;
        }
      }
    } catch (e) {
      // Ignore client env check if we are not in Vite build environment
    }

    return this.EMAIL_ENABLED;
  }
};

export default EmailFeatureManager;

