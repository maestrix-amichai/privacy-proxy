'use client';

import { useEffect, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import type { Policy } from '@/lib/types';
import { ALL_ENTITY_TYPES } from '@privacy-proxy/core';

export default function PoliciesPage() {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newPolicy, setNewPolicy] = useState({
    name: '',
    entity_types: [...ALL_ENTITY_TYPES] as string[],
    custom_terms: '',
    exclusion_terms: '',
  });

  useEffect(() => {
    loadPolicies();
  }, []);

  async function loadPolicies() {
    try {
      const supabase = createSupabaseBrowser();
      const { data } = await supabase
        .from('policies')
        .select('*')
        .order('is_default', { ascending: false });
      setPolicies(data ?? []);
    } catch {
      // Supabase not configured
    }
    setLoading(false);
  }

  async function createPolicy() {
    try {
      const supabase = createSupabaseBrowser();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      await supabase.from('policies').insert({
        name: newPolicy.name,
        entity_types: newPolicy.entity_types,
        custom_terms: newPolicy.custom_terms.split('\n').filter(Boolean),
        exclusion_terms: newPolicy.exclusion_terms.split('\n').filter(Boolean),
        is_default: policies.length === 0,
      });

      setShowCreate(false);
      setNewPolicy({ name: '', entity_types: [...ALL_ENTITY_TYPES], custom_terms: '', exclusion_terms: '' });
      loadPolicies();
    } catch (err) {
      console.error('Failed to create policy:', err);
    }
  }

  function toggleEntityType(type: string) {
    setNewPolicy((prev) => ({
      ...prev,
      entity_types: prev.entity_types.includes(type)
        ? prev.entity_types.filter((t) => t !== type)
        : [...prev.entity_types, type],
    }));
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Obfuscation Policies</h1>
          <p className="text-gray-500 mt-1">Configure what gets detected and obfuscated</p>
        </div>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary-700"
        >
          Create Policy
        </button>
      </div>

      {showCreate && (
        <div className="mt-6 bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900">New Policy</h2>

          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Policy Name</label>
              <input
                type="text"
                value={newPolicy.name}
                onChange={(e) => setNewPolicy((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g., Standard, Strict, Financial Data Only"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Entity Types to Detect</label>
              <div className="flex flex-wrap gap-2">
                {ALL_ENTITY_TYPES.map((type) => (
                  <button
                    key={type}
                    onClick={() => toggleEntityType(type)}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                      newPolicy.entity_types.includes(type)
                        ? 'bg-primary-100 text-primary-700 border-primary-300'
                        : 'bg-gray-50 text-gray-400 border-gray-200'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Always Obfuscate (one per line)</label>
              <textarea
                value={newPolicy.custom_terms}
                onChange={(e) => setNewPolicy((p) => ({ ...p, custom_terms: e.target.value }))}
                placeholder="Internal codenames, product names, etc."
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Never Obfuscate (one per line)</label>
              <textarea
                value={newPolicy.exclusion_terms}
                onChange={(e) => setNewPolicy((p) => ({ ...p, exclusion_terms: e.target.value }))}
                placeholder="Generic terms that shouldn't be obfuscated"
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
              />
            </div>

            <div className="flex justify-end gap-3">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900">
                Cancel
              </button>
              <button
                onClick={createPolicy}
                disabled={!newPolicy.name}
                className="bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
              >
                Create Policy
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 space-y-4">
        {loading ? (
          <div className="text-center py-8 text-gray-400">Loading...</div>
        ) : policies.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-400">
            No policies yet. Create one to configure which entity types get detected.
          </div>
        ) : (
          policies.map((policy) => (
            <div key={policy.id} className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <h3 className="font-semibold text-gray-900">{policy.name}</h3>
                  {policy.is_default && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">Default</span>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {policy.entity_types.map((type) => (
                  <span key={type} className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary-50 text-primary-700">
                    {type}
                  </span>
                ))}
              </div>
              {policy.custom_terms?.length > 0 && (
                <p className="mt-2 text-xs text-gray-500">
                  Always obfuscate: {policy.custom_terms.join(', ')}
                </p>
              )}
              {policy.exclusion_terms?.length > 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  Never obfuscate: {policy.exclusion_terms.join(', ')}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
