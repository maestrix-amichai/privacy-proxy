export interface Team {
  id: string;
  name: string;
  plan: 'free' | 'pro' | 'enterprise';
  created_at: string;
}

export interface TeamMember {
  team_id: string;
  user_id: string;
  role: 'admin' | 'member';
  email?: string;
}

export interface ObfuscationMapping {
  id: number;
  team_id: string;
  entity_type: string;
  original_value: string;
  obfuscated_token: string;
  detected_by: 'heuristic' | 'llm' | 'manual';
  created_by: string;
  created_at: string;
}

export interface Policy {
  id: string;
  team_id: string;
  name: string;
  entity_types: string[];
  custom_terms: string[];
  exclusion_terms: string[];
  is_default: boolean;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  team_id: string;
  user_id: string;
  action: string;
  provider: string | null;
  entities_detected: number;
  entities_obfuscated: number;
  model_used: string | null;
  created_at: string;
}

export interface Agent {
  id: string;
  team_id: string;
  user_id: string;
  name: string | null;
  last_seen: string | null;
  ollama_model: string | null;
  status: 'online' | 'offline';
  created_at: string;
}
