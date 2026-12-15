import {
  supabase,
  isSupabaseConfigured,
  AuthenticatedSession,
  getActiveAuthSession,
  setActiveAuthSession,
  hashPin,
} from './supabaseClient';

export const authService = {
  isSupabaseConfigured,
  supabase,

  // Get currently active authenticated session
  getActiveSession(): AuthenticatedSession | null {
    return getActiveAuthSession();
  },

  // Set active authenticated session
  setActiveSession(session: AuthenticatedSession | null, token?: string | null) {
    setActiveAuthSession(session, token);
  },

  // Securely hash user PIN
  hashPin(pin: string): string {
    return hashPin(pin);
  },

  // Retrieve current active session
  async getSession() {
    if (isSupabaseConfigured && supabase) {
      return await supabase.auth.getSession();
    }
    return { data: { session: null }, error: null };
  },

  // Sign out the current user
  async signOut() {
    setActiveAuthSession(null);
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    }
  }
};
export default authService;
