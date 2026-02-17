// Supabase Edge Function: AI Proxy
// Receives requests, applies heuristic obfuscation (no LLM in cloud), forwards to AI provider.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const PROVIDER_URLS: Record<string, string> = {
  openai: 'https://api.openai.com',
  anthropic: 'https://api.anthropic.com',
  gemini: 'https://generativelanguage.googleapis.com',
};

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'POST only' }), { status: 405 });
  }

  // Auth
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

  // Get team and provider key
  const { data: membership } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', user.id)
    .single();

  if (!membership) {
    return new Response(JSON.stringify({ error: 'No team found' }), { status: 403 });
  }

  const body = await req.json();
  const provider = req.headers.get('X-Target-Provider') ?? 'openai';
  const providerUrl = PROVIDER_URLS[provider];

  if (!providerUrl) {
    return new Response(JSON.stringify({ error: `Unknown provider: ${provider}` }), { status: 400 });
  }

  // Get API key
  const { data: keyData } = await supabase
    .from('provider_keys')
    .select('encrypted_key')
    .eq('team_id', membership.team_id)
    .eq('provider', provider)
    .single();

  if (!keyData) {
    return new Response(JSON.stringify({ error: `No API key for ${provider}` }), { status: 400 });
  }

  // Load team mappings for heuristic obfuscation
  const { data: mappings } = await supabase
    .from('obfuscation_mappings')
    .select('original_value, obfuscated_token')
    .eq('team_id', membership.team_id);

  // Apply obfuscation to request body (simple text replacement)
  let requestJson = JSON.stringify(body);
  const tokenMap = new Map<string, string>();

  if (mappings) {
    // Sort by length (longest first) to avoid partial replacements
    const sorted = mappings.sort((a: any, b: any) => b.original_value.length - a.original_value.length);
    for (const m of sorted) {
      const escaped = m.original_value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      requestJson = requestJson.replace(new RegExp(escaped, 'g'), m.obfuscated_token);
      tokenMap.set(m.obfuscated_token, m.original_value);
    }
  }

  // Forward to provider
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (provider === 'openai') {
    headers['Authorization'] = `Bearer ${keyData.encrypted_key}`;
  } else if (provider === 'anthropic') {
    headers['x-api-key'] = keyData.encrypted_key;
    headers['anthropic-version'] = '2023-06-01';
  } else if (provider === 'gemini') {
    headers['x-goog-api-key'] = keyData.encrypted_key;
  }

  const path = new URL(req.url).pathname.replace('/functions/v1/proxy', '');
  const providerRes = await fetch(`${providerUrl}${path || '/v1/chat/completions'}`, {
    method: 'POST',
    headers,
    body: requestJson,
  });

  let responseText = await providerRes.text();

  // De-obfuscate response
  for (const [token, original] of tokenMap) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    responseText = responseText.replace(new RegExp(escaped, 'g'), original);
  }

  // Audit log
  await supabase.from('audit_log').insert({
    team_id: membership.team_id,
    user_id: user.id,
    action: 'query',
    provider,
    entities_detected: tokenMap.size,
    entities_obfuscated: tokenMap.size,
    model_used: body.model,
  });

  return new Response(responseText, {
    status: providerRes.status,
    headers: {
      'Content-Type': 'application/json',
      'X-Privacy-Proxy-Entities': String(tokenMap.size),
    },
  });
});
