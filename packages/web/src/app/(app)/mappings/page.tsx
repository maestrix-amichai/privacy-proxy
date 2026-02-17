'use client';

import { useEffect, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import type { ObfuscationMapping } from '@/lib/types';

const ENTITY_TYPE_COLORS: Record<string, string> = {
  PERSON: 'bg-blue-100 text-blue-700',
  ORG: 'bg-purple-100 text-purple-700',
  PRODUCT: 'bg-green-100 text-green-700',
  PROJECT: 'bg-yellow-100 text-yellow-700',
  COMPETITOR: 'bg-red-100 text-red-700',
  INTERNAL_TERM: 'bg-orange-100 text-orange-700',
  FINANCIAL: 'bg-emerald-100 text-emerald-700',
  GEOGRAPHY: 'bg-cyan-100 text-cyan-700',
  EMAIL: 'bg-indigo-100 text-indigo-700',
  PHONE: 'bg-pink-100 text-pink-700',
  URL: 'bg-teal-100 text-teal-700',
  DATE: 'bg-gray-100 text-gray-700',
  CUSTOM: 'bg-slate-100 text-slate-700',
};

export default function MappingsPage() {
  const [mappings, setMappings] = useState<ObfuscationMapping[]>([]);
  const [filter, setFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadMappings();
  }, []);

  async function loadMappings() {
    try {
      const supabase = createSupabaseBrowser();
      const { data } = await supabase
        .from('obfuscation_mappings')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      setMappings(data ?? []);
    } catch {
      // Supabase not configured
    }
    setLoading(false);
  }

  const filtered = mappings.filter((m) => {
    if (typeFilter !== 'all' && m.entity_type !== typeFilter) return false;
    if (filter && !m.original_value.toLowerCase().includes(filter.toLowerCase()) &&
        !m.obfuscated_token.toLowerCase().includes(filter.toLowerCase())) return false;
    return true;
  });

  const types = [...new Set(mappings.map((m) => m.entity_type))].sort();

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Keyword Database</h1>
          <p className="text-gray-500 mt-1">{mappings.length} mappings total</p>
        </div>
      </div>

      <div className="mt-6 flex gap-4">
        <input
          type="text"
          placeholder="Search mappings..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value="all">All Types</option>
          {types.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      <div className="mt-6 bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 font-medium text-gray-500">Original Value</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">Token</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">Type</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">Detected By</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">Created</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">
                {mappings.length === 0 ? 'No mappings yet. Start using the agent to build your keyword database.' : 'No results match your filter.'}
              </td></tr>
            ) : (
              filtered.map((m) => (
                <tr key={m.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-gray-900">{m.original_value}</td>
                  <td className="px-4 py-3 font-mono text-primary-600">{m.obfuscated_token}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${ENTITY_TYPE_COLORS[m.entity_type] ?? 'bg-gray-100 text-gray-700'}`}>
                      {m.entity_type}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500">{m.detected_by}</td>
                  <td className="px-4 py-3 text-gray-400">{new Date(m.created_at).toLocaleDateString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
