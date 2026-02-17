'use client';

import { useEffect, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import type { Agent } from '@/lib/types';

export default function AgentPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [localHealth, setLocalHealth] = useState<any>(null);

  useEffect(() => {
    loadAgents();
    checkLocalAgent();
  }, []);

  async function loadAgents() {
    try {
      const supabase = createSupabaseBrowser();
      const { data } = await supabase
        .from('agents')
        .select('*')
        .order('last_seen', { ascending: false });
      setAgents(data ?? []);
    } catch {
      // Supabase not configured
    }
    setLoading(false);
  }

  async function checkLocalAgent() {
    try {
      const res = await fetch('http://localhost:8787/health', { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        setLocalHealth(await res.json());
      }
    } catch {
      setLocalHealth(null);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">Local Agent</h1>
      <p className="text-gray-500 mt-1">Install and manage your local privacy proxy agent</p>

      {/* Local agent status */}
      <div className="mt-6 bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Local Agent Status</h2>
          <button
            onClick={checkLocalAgent}
            className="text-sm text-primary-600 hover:text-primary-800"
          >
            Refresh
          </button>
        </div>

        {localHealth ? (
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-green-500"></div>
              <span className="text-sm text-gray-700">Agent is running on localhost:8787</span>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-gray-500">LLM Detection:</span>{' '}
                <span className="text-gray-900">{localHealth.llmDetection ? 'Enabled' : 'Disabled'}</span>
              </div>
              <div>
                <span className="text-gray-500">Ollama:</span>{' '}
                <span className={localHealth.ollamaAvailable ? 'text-green-600' : 'text-red-600'}>
                  {localHealth.ollamaAvailable ? 'Connected' : 'Not Available'}
                </span>
              </div>
              <div>
                <span className="text-gray-500">Model:</span>{' '}
                <span className="text-gray-900 font-mono">{localHealth.ollamaModel}</span>
              </div>
              <div>
                <span className="text-gray-500">Mappings:</span>{' '}
                <span className="text-gray-900">{localHealth.mappingCount}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-red-500"></div>
            <span className="text-sm text-gray-700">Agent is not running</span>
          </div>
        )}
      </div>

      {/* Installation */}
      <div className="mt-6 bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900">Installation</h2>
        <div className="mt-4 space-y-4">
          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">1. Install via npm</p>
            <code className="block bg-gray-900 text-green-400 px-4 py-3 rounded-lg text-sm font-mono">
              npm install -g @privacy-proxy/agent
            </code>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">2. Install Ollama (for LLM detection)</p>
            <code className="block bg-gray-900 text-green-400 px-4 py-3 rounded-lg text-sm font-mono">
              {'# Visit https://ollama.com and install\nollama pull llama3.2'}
            </code>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">3. Start the agent</p>
            <code className="block bg-gray-900 text-green-400 px-4 py-3 rounded-lg text-sm font-mono">
              privacy-agent --port 8787
            </code>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">4. Configure your API key</p>
            <code className="block bg-gray-900 text-green-400 px-4 py-3 rounded-lg text-sm font-mono whitespace-pre">
              {'curl -X POST http://localhost:8787/config \\\n  -H \'Content-Type: application/json\' \\\n  -d \'{"providerKeys":{"openai":"sk-..."}}\''}
            </code>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">5. Point your app to the proxy</p>
            <code className="block bg-gray-900 text-green-400 px-4 py-3 rounded-lg text-sm font-mono">
              OPENAI_BASE_URL=http://localhost:8787/v1
            </code>
          </div>
        </div>
      </div>

      {/* Registered agents */}
      {agents.length > 0 && (
        <div className="mt-6 bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900">Team Agents</h2>
          <div className="mt-4 space-y-3">
            {agents.map((agent) => (
              <div key={agent.id} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                <div className="flex items-center gap-3">
                  <div className={`w-3 h-3 rounded-full ${agent.status === 'online' ? 'bg-green-500' : 'bg-gray-300'}`}></div>
                  <span className="text-sm text-gray-900">{agent.name ?? 'Unnamed Agent'}</span>
                </div>
                <div className="text-xs text-gray-400">
                  {agent.last_seen ? `Last seen ${new Date(agent.last_seen).toLocaleString()}` : 'Never connected'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
