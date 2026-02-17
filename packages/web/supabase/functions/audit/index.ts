// Supabase Edge Function: Audit
// Receives audit events from local agents and stores them.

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
  const { events } = body as {
    events: {
      action: string;
      provider?: string;
      entitiesDetected: number;
      entitiesObfuscated: number;
      model?: string;
      agentId?: string;
      timestamp: string;
    }[];
  };

  if (!events || events.length === 0) {
    return new Response(JSON.stringify({ error: 'No events' }), { status: 400 });
  }

  const rows = events.map((e) => ({
    team_id: membership.team_id,
    user_id: user.id,
    action: e.action,
    provider: e.provider ?? null,
    entities_detected: e.entitiesDetected,
    entities_obfuscated: e.entitiesObfuscated,
    model_used: e.model ?? null,
    agent_id: e.agentId ?? null,
    created_at: e.timestamp,
  }));

  const { error } = await supabase.from('audit_log').insert(rows);

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  return new Response(JSON.stringify({ logged: rows.length }));
});
