// ====================================================================
// Supabase Edge Function: google-maps-config
// Purpose: Securely serves and updates Google Maps Platform configuration
//          with verified Super Admin authority and Supabase PostgreSQL persistence.
// ====================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SUPER_ADMIN_EMAILS = [
  'business.wages@gmail.com',
  'superadmin@businesswages.com',
];

function isSuperAdmin(email?: string): boolean {
  if (!email) return false;
  return SUPER_ADMIN_EMAILS.includes(email.toLowerCase().trim());
}

function maskSecret(secret?: string): string {
  if (!secret || secret.length < 8) return secret ? '••••••••' : '';
  return secret.slice(0, 6) + '••••••••' + secret.slice(-4);
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const supabase = createClient(supabaseUrl, supabaseServiceKey || supabaseAnonKey);

    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('google_maps_config')
        .select('*')
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error && error.code !== 'PGRST116') {
        console.error('[google-maps-config] Query error:', error);
      }

      const defaultBrowserKey = Deno.env.get('GOOGLE_MAPS_BROWSER_API_KEY') || Deno.env.get('GOOGLE_MAPS_API_KEY') || '';
      const serverKey = Deno.env.get('GOOGLE_MAPS_SERVER_API_KEY') || Deno.env.get('GOOGLE_MAPS_API_KEY') || data?.server_secret_reference || '';
      const defaultMapId = Deno.env.get('GOOGLE_MAPS_MAP_ID') || '';

      const publicConfig = {
        enabled: data?.enabled ?? true,
        browserApiKey: data?.browser_key_reference || defaultBrowserKey,
        hasServerApiKey: Boolean(serverKey && serverKey.length > 5),
        maskedServerApiKey: serverKey ? maskSecret(serverKey) : '',
        defaultLocation: data?.default_location || {
          lat: 28.6139,
          lng: 77.2090,
          city: 'New Delhi',
          address: 'Connaught Place, New Delhi, India',
        },
        defaultZoom: data?.default_zoom || 12,
        mapTypeId: data?.map_type_id || 'roadmap',
        mapId: data?.map_id || defaultMapId,
        enabledApis: data?.enabled_apis || {
          mapsJs: true,
          places: true,
          geocoding: true,
          routes: true,
        },
        validationStatus: data?.validation_status || 'UNTESTED',
        lastValidationError: data?.last_validation_error,
        lastVerifiedAt: data?.last_verified_at,
        updatedBy: data?.updated_by || 'SYSTEM',
        updatedAt: data?.updated_at || new Date().toISOString(),
        version: data?.version || 1,
      };

      return new Response(JSON.stringify({ success: true, config: publicConfig }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (req.method === 'POST') {
      // Super Admin Only: Require verified Supabase Auth JWT (never trust client headers)
      const authHeader = req.headers.get('Authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Unauthorized: Missing or invalid authentication token.' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const token = authHeader.replace('Bearer ', '').trim();
      const authClient = createClient(supabaseUrl, supabaseAnonKey || supabaseServiceKey);
      const { data: { user }, error: authErr } = await authClient.auth.getUser(token);

      if (authErr || !user || !isSuperAdmin(user.email)) {
        return new Response(
          JSON.stringify({ success: false, error: 'Forbidden: Super Administrator privilege required.' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const actorEmail = user.email!;
      const body = await req.json();

      const { data: current } = await supabase
        .from('google_maps_config')
        .select('*')
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle();

      const newVersion = (current?.version || 0) + 1;
      const serverKey = body.serverApiKey && !body.serverApiKey.includes('••••')
        ? body.serverApiKey.trim()
        : current?.server_secret_reference || '';

      const updatedRecord = {
        id: current?.id || '00000000-0000-0000-0000-000000000001',
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : (current?.enabled ?? true),
        browser_key_reference: body.browserApiKey !== undefined ? body.browserApiKey.trim() : (current?.browser_key_reference || ''),
        server_secret_reference: serverKey,
        default_location: body.defaultLocation || current?.default_location || { lat: 28.6139, lng: 77.2090, city: 'New Delhi', address: 'Connaught Place, New Delhi, India' },
        default_zoom: typeof body.defaultZoom === 'number' ? body.defaultZoom : (current?.default_zoom || 12),
        map_type_id: body.mapTypeId || current?.map_type_id || 'roadmap',
        map_id: body.mapId !== undefined ? body.mapId.trim() : (current?.map_id || ''),
        enabled_apis: body.enabledApis || current?.enabled_apis || { mapsJs: true, places: true, geocoding: true, routes: true },
        validation_status: current?.validation_status || 'UNTESTED',
        updated_by: actorEmail,
        updated_at: new Date().toISOString(),
        version: newVersion,
      };

      const { error: upsertErr } = await supabase
        .from('google_maps_config')
        .upsert(updatedRecord);

      if (upsertErr) {
        throw new Error('Supabase upsert failed: ' + upsertErr.message);
      }

      await supabase.from('admin_audit_logs').insert({
        admin_id: user.id,
        admin_email: actorEmail,
        action: 'GOOGLE_MAPS_CONFIG_UPDATED',
        category: 'INTEGRATIONS',
        setting_key: 'google_maps_config',
        new_value: {
          enabled: updatedRecord.enabled,
          version: newVersion,
          defaultLocation: updatedRecord.default_location,
        },
        details: `Super Admin ${actorEmail} updated Google Maps configuration to version ${newVersion}`,
        status: 'SUCCESS',
        ip_address: req.headers.get('x-forwarded-for') || '127.0.0.1',
        created_at: new Date().toISOString(),
      });

      return new Response(
        JSON.stringify({
          success: true,
          message: 'Google Maps configuration updated.',
          version: newVersion,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  } catch (err: any) {
    console.error('[google-maps-config] Error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err.message || 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
