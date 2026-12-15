// ====================================================================
// Supabase Edge Function: maps-routes
// Purpose: Server proxy for Routes API (Directions, Distance & Duration)
//          Protects Server API key and computes accurate travel metrics.
// ====================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: config } = await supabase
      .from('google_maps_config')
      .select('*')
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (config && config.enabled === false) {
      return new Response(
        JSON.stringify({ success: false, error: 'Routes service is disabled by Super Administrator.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const serverKey =
      Deno.env.get('GOOGLE_MAPS_SERVER_API_KEY') ||
      Deno.env.get('GOOGLE_MAPS_API_KEY') ||
      config?.server_secret_reference ||
      config?.browser_key_reference ||
      '';

    const body = await req.json();
    const { origin, destination, travelMode = 'DRIVE' } = body;

    if (!origin || !destination || typeof origin.lat !== 'number' || typeof destination.lat !== 'number') {
      return new Response(
        JSON.stringify({ success: false, error: 'Valid origin and destination coordinates are required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!serverKey) {
      return new Response(
        JSON.stringify({
          success: false,
          code: 'MAPS_CONFIGURATION_REQUIRED',
          error: 'Google Maps Server API key is not configured on the server.',
        }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': serverKey,
        'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
        travelMode,
        routingPreference: travelMode === 'DRIVE' ? 'TRAFFIC_UNAWARE' : undefined,
      }),
    });

    const data = await response.json();

    if (response.ok && data.routes?.[0]) {
      const route = data.routes[0];
      const distanceMeters = route.distanceMeters || 0;
      const durationStr = route.duration || '0s';
      const durationSeconds = parseInt(durationStr.replace('s', ''), 10) || 0;

      return new Response(
        JSON.stringify({
          success: true,
          data: {
            distanceMeters,
            durationSeconds,
            distanceFormatted: distanceMeters >= 1000 ? `${(distanceMeters / 1000).toFixed(1)} km` : `${distanceMeters} m`,
            durationFormatted: durationSeconds >= 3600
              ? `${Math.floor(durationSeconds / 3600)} hr ${Math.round((durationSeconds % 3600) / 60)} mins`
              : `${Math.round(durationSeconds / 60)} mins`,
            polyline: route.polyline?.encodedPolyline,
            travelMode,
          },
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ success: false, error: data.error?.message || 'Routes API failed to compute path.' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err.message || 'Routes service failed.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
