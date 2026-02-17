'use client';

import { useEffect, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { StatCard } from '@/components/stat-card';

interface OrgStats {
  totalTeams: number;
  totalUsers: number;
  totalMappings: number;
  totalQueries: number;
  totalAgents: number;
  activeAgents: number;
  providerBreakdown: Record<string, number>;
  entityTypeBreakdown: Record<string, number>;
}

export default function AdminPage() {
  const [stats, setStats] = useState<OrgStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    loadAdminStats();
  }, []);

  async function loadAdminStats() {
    try {
      const supabase = createSupabaseBrowser();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      // Check if user is team admin
      const { data: membership } = await supabase
        .from('team_members')
        .select('team_id, role')
        .eq('user_id', user.id)
        .single();

      if (!membership || membership.role !== 'admin') {
        setLoading(false);
        return;
      }

      setIsAdmin(true);
      const teamId = membership.team_id;

      // Load stats
      const [membersRes, mappingsRes, auditRes, agentsRes] = await Promise.all([
        supabase.from('team_members').select('*', { count: 'exact', head: true }).eq('team_id', teamId),
        supabase.from('obfuscation_mappings').select('*', { count: 'exact', head: true }).eq('team_id', teamId),
        supabase.from('audit_log').select('provider, entities_detected, entities_obfuscated').eq('team_id', teamId).limit(10000),
        supabase.from('agents').select('status').eq('team_id', teamId),
      ]);

      // Provider breakdown
      const providerBreakdown: Record<string, number> = {};
      for (const entry of auditRes.data ?? []) {
        const p = entry.provider ?? 'unknown';
        providerBreakdown[p] = (providerBreakdown[p] ?? 0) + 1;
      }

      // Entity type breakdown
      const { data: mappingTypes } = await supabase
        .from('obfuscation_mappings')
        .select('entity_type')
        .eq('team_id', teamId);

      const entityTypeBreakdown: Record<string, number> = {};
      for (const m of mappingTypes ?? []) {
        entityTypeBreakdown[m.entity_type] = (entityTypeBreakdown[m.entity_type] ?? 0) + 1;
      }

      const agents = agentsRes.data ?? [];

      setStats({
        totalTeams: 1,
        totalUsers: membersRes.count ?? 0,
        totalMappings: mappingsRes.count ?? 0,
        totalQueries: auditRes.data?.length ?? 0,
        totalAgents: agents.length,
        activeAgents: agents.filter((a) => a.status === 'online').length,
        providerBreakdown,
        entityTypeBreakdown,
      });
    } catch {
      // Supabase not configured
    }
    setLoading(false);
  }

  if (loading) {
    return <div className="text-center py-16 text-gray-400">Loading...</div>;
  }

  if (!isAdmin) {
    return (
      <div className="text-center py-16">
        <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
        <p className="text-gray-500 mt-2">You need admin role to access this page.</p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
      <p className="text-gray-500 mt-1">Organization-wide privacy proxy overview</p>

      {stats && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mt-8">
            <StatCard label="Team Members" value={stats.totalUsers} />
            <StatCard label="Keyword Mappings" value={stats.totalMappings} />
            <StatCard label="Total Queries" value={stats.totalQueries} />
            <StatCard label="Total Agents" value={stats.totalAgents} />
            <StatCard label="Active Agents" value={stats.activeAgents} changeType="positive" />
            <StatCard label="Providers Used" value={Object.keys(stats.providerBreakdown).length} />
          </div>

          {/* Provider Breakdown */}
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900">Queries by Provider</h2>
              <div className="mt-4 space-y-3">
                {Object.entries(stats.providerBreakdown).sort((a, b) => b[1] - a[1]).map(([provider, count]) => (
                  <div key={provider} className="flex items-center justify-between">
                    <span className="text-sm text-gray-700 capitalize">{provider}</span>
                    <div className="flex items-center gap-3">
                      <div className="w-32 h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary-500 rounded-full"
                          style={{ width: `${(count / stats.totalQueries) * 100}%` }}
                        />
                      </div>
                      <span className="text-sm font-medium text-gray-900 w-12 text-right">{count}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900">Mappings by Entity Type</h2>
              <div className="mt-4 space-y-3">
                {Object.entries(stats.entityTypeBreakdown).sort((a, b) => b[1] - a[1]).map(([type, count]) => (
                  <div key={type} className="flex items-center justify-between">
                    <span className="text-sm text-gray-700">{type}</span>
                    <div className="flex items-center gap-3">
                      <div className="w-32 h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-green-500 rounded-full"
                          style={{ width: `${(count / stats.totalMappings) * 100}%` }}
                        />
                      </div>
                      <span className="text-sm font-medium text-gray-900 w-12 text-right">{count}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Compliance */}
          <div className="mt-8 bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900">Compliance Report</h2>
            <p className="text-sm text-gray-500 mt-1">Summary of data protection measures</p>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-4 bg-green-50 rounded-lg border border-green-200">
                <p className="text-sm font-medium text-green-800">PII Detection</p>
                <p className="text-2xl font-bold text-green-900 mt-1">{stats.totalMappings}</p>
                <p className="text-xs text-green-600 mt-1">unique entities detected and tokenized</p>
              </div>
              <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                <p className="text-sm font-medium text-blue-800">Queries Processed</p>
                <p className="text-2xl font-bold text-blue-900 mt-1">{stats.totalQueries}</p>
                <p className="text-xs text-blue-600 mt-1">AI requests with privacy protection</p>
              </div>
              <div className="p-4 bg-purple-50 rounded-lg border border-purple-200">
                <p className="text-sm font-medium text-purple-800">Data Locality</p>
                <p className="text-2xl font-bold text-purple-900 mt-1">{stats.activeAgents}/{stats.totalAgents}</p>
                <p className="text-xs text-purple-600 mt-1">local agents with on-device processing</p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
