// ====================================================================
// Supabase Edge Function: maps-geocode
// Purpose: Server proxy for Geocoding and Reverse Geocoding
//          Keeps Server API key private from browser clients.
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
        JSON.stringify({ success: false, error: 'Google Maps Geocoding is disabled by Super Administrator.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const serverKey =
      Deno.env.get('GOOGLE_MAPS_SERVER_API_KEY') ||
      Deno.env.get('GOOGLE_MAPS_API_KEY') ||
      config?.server_secret_reference ||
      config?.browser_key_reference ||
      '';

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

    const body = await req.json();
    const { address, lat, lng } = body;

    if (address) {
      const gUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${encodeURIComponent(serverKey)}`;
      const gRes = await fetch(gUrl);
      const gData = await gRes.json();

      if (gData.status === 'OK' && gData.results?.[0]) {
        const item = gData.results[0];
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              lat: item.geometry.location.lat,
              lng: item.geometry.location.lng,
              formattedAddress: item.formatted_address,
              placeId: item.place_id,
            },
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ success: false, error: gData.error_message || `Geocoding status: ${gData.status}` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    } else if (typeof lat === 'number' && typeof lng === 'number') {
      const gUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(serverKey)}`;
      const gRes = await fetch(gUrl);
      const gData = await gRes.json();

      if (gData.status === 'OK' && gData.results?.[0]) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              lat,
              lng,
              formattedAddress: gData.results[0].formatted_address,
              placeId: gData.results[0].place_id,
            },
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ success: false, error: gData.error_message || `Reverse geocoding status: ${gData.status}` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ success: false, error: 'Provide either an address string or lat/lng coordinates.' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err.message || 'Geocoding failed.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
