'use client';

import { useEffect, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';

interface ProviderConfig {
  openai: string;
  anthropic: string;
  gemini: string;
}

export default function SettingsPage() {
  const [providerKeys, setProviderKeys] = useState<ProviderConfig>({ openai: '', anthropic: '', gemini: '' });
  const [saved, setSaved] = useState(false);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    loadSettings();
  }, []);

  async function loadSettings() {
    try {
      const supabase = createSupabaseBrowser();
      const { data: { user: authUser } } = await supabase.auth.getUser();
      setUser(authUser);

      if (authUser) {
        const { data } = await supabase
          .from('provider_keys')
          .select('provider, encrypted_key');

        if (data) {
          const keys: ProviderConfig = { openai: '', anthropic: '', gemini: '' };
          for (const row of data) {
            if (row.provider in keys) {
              (keys as any)[row.provider] = row.encrypted_key ? '***configured***' : '';
            }
          }
          setProviderKeys(keys);
        }
      }
    } catch {
      // Supabase not configured
    }
  }

  async function saveSettings() {
    try {
      const supabase = createSupabaseBrowser();

      for (const [provider, key] of Object.entries(providerKeys)) {
        if (key && key !== '***configured***') {
          await supabase.from('provider_keys').upsert({
            provider,
            encrypted_key: key,  // In production, encrypt before storing
          }, { onConflict: 'team_id,provider' });
        }
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      console.error('Failed to save:', err);
    }
  }

  async function signOut() {
    const supabase = createSupabaseBrowser();
    await supabase.auth.signOut();
    window.location.href = '/';
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
      <p className="text-gray-500 mt-1">Configure AI providers and account settings</p>

      {/* Account */}
      <div className="mt-8 bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900">Account</h2>
        {user ? (
          <div className="mt-4 flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-700">{user.email}</p>
              <p className="text-xs text-gray-400 mt-1">User ID: {user.id}</p>
            </div>
            <button
              onClick={signOut}
              className="text-sm text-red-600 hover:text-red-800"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <p className="mt-4 text-sm text-gray-500">Not signed in. Sign in to sync settings across devices.</p>
        )}
      </div>

      {/* Provider API Keys */}
      <div className="mt-6 bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900">AI Provider API Keys</h2>
        <p className="text-sm text-gray-500 mt-1">
          These keys are used when routing through the cloud proxy. For local agent use, configure keys via the agent CLI.
        </p>

        <div className="mt-4 space-y-4">
          {(['openai', 'anthropic', 'gemini'] as const).map((provider) => (
            <div key={provider}>
              <label className="block text-sm font-medium text-gray-700 mb-1 capitalize">{provider} API Key</label>
              <input
                type="password"
                value={providerKeys[provider]}
                onChange={(e) => setProviderKeys((prev) => ({ ...prev, [provider]: e.target.value }))}
                placeholder={`Enter your ${provider} API key`}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg text-sm font-mono"
              />
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button
            onClick={saveSettings}
            className="bg-primary-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-primary-700"
          >
            Save Keys
          </button>
          {saved && <span className="text-sm text-green-600">Saved!</span>}
        </div>
      </div>

      {/* Danger Zone */}
      <div className="mt-6 bg-white rounded-xl border border-red-200 p-6">
        <h2 className="text-lg font-semibold text-red-700">Danger Zone</h2>
        <div className="mt-4 flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-900 font-medium">Delete all keyword mappings</p>
            <p className="text-xs text-gray-500">This removes all obfuscation mappings from the cloud database.</p>
          </div>
          <button className="border border-red-300 text-red-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-50">
            Delete All
          </button>
        </div>
      </div>
    </div>
  );
}
