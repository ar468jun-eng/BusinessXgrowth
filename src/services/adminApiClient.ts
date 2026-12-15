import { supabase, getAuthToken } from './supabaseClient';

export interface AdminApiResponse<T = any> {
  success: boolean;
  error?: string;
  message?: string;
  [key: string]: any;
}

export async function getAdminHeaders(): Promise<HeadersInit> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  let bearerToken = getAuthToken();

  if (!bearerToken && supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        bearerToken = session.access_token;
      }
    } catch {
      // ignore
    }
  }

  if (bearerToken) {
    headers['Authorization'] = `Bearer ${bearerToken}`;
  }

  return headers;
}

export const adminApiClient = {
  async get<T = any>(endpoint: string): Promise<T> {
    const headers = await getAdminHeaders();
    const res = await fetch(endpoint, { method: 'GET', headers });
    const data = await res.json();
    if (!res.ok && !data.success) {
      throw new Error(data.error || `Request failed with status ${res.status}`);
    }
    return data;
  },

  async post<T = any>(endpoint: string, body?: any): Promise<T> {
    const headers = await getAdminHeaders();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok && !data.success) {
      throw new Error(data.error || data.message || `Request failed with status ${res.status}`);
    }
    return data;
  },

  async patch<T = any>(endpoint: string, body?: any): Promise<T> {
    const headers = await getAdminHeaders();
    const res = await fetch(endpoint, {
      method: 'PATCH',
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok && !data.success) {
      throw new Error(data.error || data.message || `Request failed with status ${res.status}`);
    }
    return data;
  },
};

export default adminApiClient;
