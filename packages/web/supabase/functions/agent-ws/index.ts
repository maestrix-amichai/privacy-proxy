// Supabase Edge Function: Agent WebSocket
// Handles WebSocket connections from local agents for real-time sync.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req: Request) => {
  // Check for WebSocket upgrade
  const upgrade = req.headers.get('upgrade') || '';
  if (upgrade.toLowerCase() !== 'websocket') {
    return new Response(JSON.stringify({
      error: 'WebSocket upgrade required',
      info: 'Connect via WebSocket for real-time agent sync',
    }), { status: 426 });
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

  const { socket, response } = Deno.upgradeWebSocket(req);

  // Register agent
  const agentId = req.headers.get('X-Agent-Id') ?? crypto.randomUUID();
  await supabase.from('agents').upsert({
    id: agentId,
    team_id: membership.team_id,
    user_id: user.id,
    status: 'online',
    last_seen: new Date().toISOString(),
  }, { onConflict: 'id' });

  socket.onopen = () => {
    console.log(`Agent ${agentId} connected`);
  };

  socket.onmessage = async (event) => {
    try {
      const message = JSON.parse(event.data);

      switch (message.type) {
        case 'heartbeat':
          await supabase.from('agents').update({
            last_seen: new Date().toISOString(),
            status: 'online',
            ollama_model: message.payload?.ollamaModel,
          }).eq('id', agentId);
          break;

        case 'sync_mappings':
          // Agent sending its mappings — merge into cloud
          if (message.payload?.mappings) {
            const rows = message.payload.mappings.map((m: any) => ({
              team_id: membership.team_id,
              entity_type: m.entityType,
              original_value: m.originalValue,
              obfuscated_token: m.token,
              detected_by: m.detectedBy,
              created_by: user.id,
            }));
            await supabase.from('obfuscation_mappings')
              .upsert(rows, { onConflict: 'team_id,entity_type,original_value', ignoreDuplicates: true });

            // Send back the full set from cloud
            const { data: cloudMappings } = await supabase
              .from('obfuscation_mappings')
              .select('entity_type, original_value, obfuscated_token, detected_by')
              .eq('team_id', membership.team_id);

            socket.send(JSON.stringify({
              type: 'sync_mappings',
              payload: {
                mappings: (cloudMappings ?? []).map((m: any) => ({
                  entityType: m.entity_type,
                  originalValue: m.original_value,
                  token: m.obfuscated_token,
                  detectedBy: m.detected_by,
                })),
              },
            }));
          }
          break;

        case 'mapping_update':
          // Single new mapping from agent
          await supabase.from('obfuscation_mappings').upsert({
            team_id: membership.team_id,
            entity_type: message.payload.entityType,
            original_value: message.payload.originalValue,
            obfuscated_token: message.payload.token,
            detected_by: message.payload.detectedBy,
            created_by: user.id,
          }, { onConflict: 'team_id,entity_type,original_value', ignoreDuplicates: true });
          break;

        case 'audit_event':
          await supabase.from('audit_log').insert({
            team_id: membership.team_id,
            user_id: user.id,
            action: message.payload.action ?? 'query',
            provider: message.payload.provider,
            entities_detected: message.payload.entitiesDetected ?? 0,
            entities_obfuscated: message.payload.entitiesObfuscated ?? 0,
            model_used: message.payload.model,
            agent_id: agentId,
          });
          break;
      }
    } catch (error) {
      console.error('Error processing message:', error);
    }
  };

  socket.onclose = async () => {
    await supabase.from('agents').update({ status: 'offline' }).eq('id', agentId);
    console.log(`Agent ${agentId} disconnected`);
  };

  return response;
});
