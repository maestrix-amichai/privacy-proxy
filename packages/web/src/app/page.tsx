import Link from 'next/link';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-950 via-primary-900 to-primary-800">
      {/* Header */}
      <header className="container mx-auto px-6 py-6 flex items-center justify-between">
        <div className="text-white font-bold text-xl">Privacy Proxy</div>
        <div className="flex items-center gap-4">
          <Link href="/dashboard" className="text-primary-200 hover:text-white text-sm">
            Dashboard
          </Link>
          <Link
            href="/auth/callback"
            className="bg-white text-primary-900 px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary-50"
          >
            Sign In
          </Link>
        </div>
      </header>

      {/* Hero */}
      <main className="container mx-auto px-6 pt-20 pb-32">
        <div className="max-w-3xl">
          <h1 className="text-5xl font-bold text-white leading-tight">
            Use frontier AI models
            <br />
            <span className="text-primary-300">without leaking sensitive data</span>
          </h1>
          <p className="text-xl text-primary-200 mt-6 max-w-2xl">
            Privacy Proxy sits between your apps and AI providers, automatically detecting
            and obfuscating PII and business-proprietary data before it leaves your machine.
            The AI never sees your real data.
          </p>
          <div className="mt-10 flex gap-4">
            <Link
              href="/agent"
              className="bg-white text-primary-900 px-6 py-3 rounded-lg font-medium hover:bg-primary-50 inline-flex items-center gap-2"
            >
              Install Local Agent
            </Link>
            <Link
              href="/dashboard"
              className="border border-primary-400 text-white px-6 py-3 rounded-lg font-medium hover:bg-primary-800 inline-flex items-center gap-2"
            >
              Open Dashboard
            </Link>
          </div>
        </div>

        {/* How it works */}
        <div className="mt-32 grid grid-cols-1 md:grid-cols-3 gap-8">
          {[
            {
              step: '1',
              title: 'Point your app to localhost',
              desc: 'Change your AI API base URL to the local agent. One line of config — your app code stays the same.',
            },
            {
              step: '2',
              title: 'Data is auto-obfuscated',
              desc: 'The local LLM (Ollama) detects all PII and proprietary data. Names, companies, financials, products — all replaced with tokens.',
            },
            {
              step: '3',
              title: 'AI responds, we de-obfuscate',
              desc: 'The AI builds your slides, writes your code, analyzes your data — using tokens. We swap tokens back to real values before you see it.',
            },
          ].map((item) => (
            <div key={item.step} className="bg-primary-800/50 rounded-xl p-6 border border-primary-700">
              <div className="w-10 h-10 rounded-full bg-primary-600 text-white flex items-center justify-center font-bold text-lg mb-4">
                {item.step}
              </div>
              <h3 className="text-lg font-semibold text-white">{item.title}</h3>
              <p className="text-primary-300 mt-2 text-sm">{item.desc}</p>
            </div>
          ))}
        </div>

        {/* Features grid */}
        <div className="mt-32">
          <h2 className="text-3xl font-bold text-white text-center mb-12">
            Everything you need for AI privacy
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { title: 'Local LLM Detection', desc: 'Ollama-powered entity detection catches what regex misses — products, codenames, jargon.' },
              { title: 'Multi-Provider', desc: 'Works with OpenAI, Anthropic, and Gemini. Switch providers without changing anything.' },
              { title: 'Team Shared DB', desc: 'Consistent obfuscation across your team. Shared keyword database in the cloud.' },
              { title: 'Audit Trail', desc: 'Every query logged. See what was detected, obfuscated, and which provider was used.' },
              { title: 'Custom Policies', desc: 'Configure which entity types to detect. Add always/never obfuscate terms.' },
              { title: 'Streaming Support', desc: 'Full SSE streaming support. De-obfuscation happens in real-time as tokens arrive.' },
            ].map((feature) => (
              <div key={feature.title} className="bg-primary-800/30 rounded-lg p-5 border border-primary-700/50">
                <h3 className="font-semibold text-white">{feature.title}</h3>
                <p className="text-primary-300 text-sm mt-1">{feature.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
