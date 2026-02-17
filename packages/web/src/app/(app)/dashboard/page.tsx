import { StatCard } from '@/components/stat-card';
import { createSupabaseServer } from '@/lib/supabase-server';

export default async function DashboardPage() {
  let stats = { totalQueries: 0, entitiesDetected: 0, entitiesObfuscated: 0, mappingsCount: 0 };

  try {
    const supabase = await createSupabaseServer();
    const { data: user } = await supabase.auth.getUser();

    if (user?.user) {
      const { count: queryCount } = await supabase
        .from('audit_log')
        .select('*', { count: 'exact', head: true });

      const { data: auditData } = await supabase
        .from('audit_log')
        .select('entities_detected, entities_obfuscated')
        .limit(1000);

      const { count: mappingsCount } = await supabase
        .from('obfuscation_mappings')
        .select('*', { count: 'exact', head: true });

      const totalDetected = auditData?.reduce((sum, r) => sum + (r.entities_detected || 0), 0) ?? 0;
      const totalObfuscated = auditData?.reduce((sum, r) => sum + (r.entities_obfuscated || 0), 0) ?? 0;

      stats = {
        totalQueries: queryCount ?? 0,
        entitiesDetected: totalDetected,
        entitiesObfuscated: totalObfuscated,
        mappingsCount: mappingsCount ?? 0,
      };
    }
  } catch {
    // Supabase not configured yet — show zeros
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
      <p className="text-gray-500 mt-1">Privacy proxy usage overview</p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mt-8">
        <StatCard label="Total Queries" value={stats.totalQueries} />
        <StatCard label="Entities Detected" value={stats.entitiesDetected} />
        <StatCard label="Entities Obfuscated" value={stats.entitiesObfuscated} />
        <StatCard label="Keyword Mappings" value={stats.mappingsCount} />
      </div>

      <div className="mt-8 bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900">Quick Start</h2>
        <div className="mt-4 space-y-4">
          <div className="flex items-start gap-4">
            <div className="w-8 h-8 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-sm flex-shrink-0">1</div>
            <div>
              <p className="font-medium text-gray-900">Install the local agent</p>
              <code className="text-sm bg-gray-100 px-2 py-1 rounded mt-1 inline-block">npm install -g @privacy-proxy/agent</code>
            </div>
          </div>
          <div className="flex items-start gap-4">
            <div className="w-8 h-8 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-sm flex-shrink-0">2</div>
            <div>
              <p className="font-medium text-gray-900">Start the agent</p>
              <code className="text-sm bg-gray-100 px-2 py-1 rounded mt-1 inline-block">privacy-agent --port 8787</code>
            </div>
          </div>
          <div className="flex items-start gap-4">
            <div className="w-8 h-8 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-sm flex-shrink-0">3</div>
            <div>
              <p className="font-medium text-gray-900">Configure your API key</p>
              <code className="text-sm bg-gray-100 px-2 py-1 rounded mt-1 inline-block whitespace-pre">{'curl -X POST http://localhost:8787/config \\\n  -H \'Content-Type: application/json\' \\\n  -d \'{"providerKeys":{"openai":"sk-..."}}\''}</code>
            </div>
          </div>
          <div className="flex items-start gap-4">
            <div className="w-8 h-8 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-sm flex-shrink-0">4</div>
            <div>
              <p className="font-medium text-gray-900">Point your app to the proxy</p>
              <code className="text-sm bg-gray-100 px-2 py-1 rounded mt-1 inline-block">OPENAI_BASE_URL=http://localhost:8787/v1</code>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
