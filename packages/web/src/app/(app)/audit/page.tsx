'use client';

import { useEffect, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import type { AuditLogEntry } from '@/lib/types';

export default function AuditPage() {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadAudit();
  }, []);

  async function loadAudit() {
    try {
      const supabase = createSupabaseBrowser();
      const { data } = await supabase
        .from('audit_log')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      setEntries(data ?? []);
    } catch {
      // Supabase not configured
    }
    setLoading(false);
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">Audit Log</h1>
      <p className="text-gray-500 mt-1">All AI proxy requests and configuration changes</p>

      <div className="mt-6 bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 font-medium text-gray-500">Time</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">Action</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">Provider</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">Model</th>
              <th className="text-right px-4 py-3 font-medium text-gray-500">Detected</th>
              <th className="text-right px-4 py-3 font-medium text-gray-500">Obfuscated</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">Loading...</td></tr>
            ) : entries.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                No audit entries yet. Queries will appear here once you start using the proxy.
              </td></tr>
            ) : (
              entries.map((entry) => (
                <tr key={entry.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                    {new Date(entry.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                      entry.action === 'query' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
                    }`}>
                      {entry.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-700">{entry.provider ?? '-'}</td>
                  <td className="px-4 py-3 text-gray-500 font-mono text-xs">{entry.model_used ?? '-'}</td>
                  <td className="px-4 py-3 text-right text-gray-700">{entry.entities_detected}</td>
                  <td className="px-4 py-3 text-right text-primary-600 font-medium">{entry.entities_obfuscated}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
