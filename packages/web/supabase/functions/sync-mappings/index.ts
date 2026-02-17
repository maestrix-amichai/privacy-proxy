// Supabase Edge Function: Sync Mappings
// Receives mappings from the local agent and upserts into the shared team DB.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'POST only' }), { status: 405 });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const { data: membership } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', user.id)
    .single();

  if (!membership) {
    return new Response(JSON.stringify({ error: 'No team' }), { status: 403 });
  }

  const body = await req.json();
  const { mappings, direction } = body as {
    mappings: { entityType: string; originalValue: string; token: string; detectedBy: string }[];
    direction: 'push' | 'pull';
  };

  if (direction === 'push' && mappings) {
    // Agent pushing mappings to cloud
    const rows = mappings.map((m) => ({
      team_id: membership.team_id,
      entity_type: m.entityType,
      original_value: m.originalValue,
      obfuscated_token: m.token,
      detected_by: m.detectedBy,
      created_by: user.id,
    }));

    const { error } = await supabase
      .from('obfuscation_mappings')
      .upsert(rows, { onConflict: 'team_id,entity_type,original_value', ignoreDuplicates: true });

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), { status: 500 });
    }

    return new Response(JSON.stringify({ synced: rows.length }));
  }

  if (direction === 'pull') {
    // Agent pulling mappings from cloud
    const { data: cloudMappings } = await supabase
      .from('obfuscation_mappings')
      .select('entity_type, original_value, obfuscated_token, detected_by')
      .eq('team_id', membership.team_id);

    return new Response(JSON.stringify({
      mappings: (cloudMappings ?? []).map((m: any) => ({
        entityType: m.entity_type,
        originalValue: m.original_value,
        token: m.obfuscated_token,
        detectedBy: m.detected_by,
      })),
    }));
  }

  return new Response(JSON.stringify({ error: 'Invalid direction' }), { status: 400 });
});
