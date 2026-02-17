#!/usr/bin/env bash
set -euo pipefail

# ═══════════════════════════════════════════════════════════════
# Privacy Proxy — Full Test Suite Runner
#
# Test layers:
#   1. Core unit tests (tokenizer, deobfuscation)
#   2. Provider adapter tests (OpenAI, Anthropic, Gemini)
#   3. AI-powered tests (requires GEMINI_API_KEY):
#      - Entity detection via Gemini
#      - Red Team agent (security analysis — adversarial)
#      - Quality agent (usefulness analysis)
#      - End-to-end simulated AI conversation
# ═══════════════════════════════════════════════════════════════

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

# Load .env if it exists
if [ -f "$ROOT_DIR/.env" ]; then
  set -o allexport
  source "$ROOT_DIR/.env"
  set +o allexport
fi

PASS=0
FAIL=0
ERRORS=()

run_suite() {
  local name="$1"
  local cmd="$2"

  echo ""
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo "  Running: $name"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo ""

  if eval "$cmd"; then
    PASS=$((PASS + 1))
    echo ""
    echo "  PASS  $name"
  else
    FAIL=$((FAIL + 1))
    ERRORS+=("$name")
    echo ""
    echo "  FAIL  $name"
  fi
}

echo ""
echo "═══════════════════════════════════════════════════"
echo "  PRIVACY PROXY — FULL TEST SUITE"
echo "═══════════════════════════════════════════════════"
echo "  Start time: $(date)"
echo ""

# ─── Unit Tests (no API key needed) ──────────────────
run_suite "Core: Tokenizer" \
  "pnpm --filter @privacy-proxy/core exec vitest run src/__tests__/tokenizer.test.ts --reporter=verbose"

run_suite "Core: De-obfuscation" \
  "pnpm --filter @privacy-proxy/core exec vitest run src/__tests__/deobfuscate.test.ts --reporter=verbose"

run_suite "Agent: Provider Adapters" \
  "pnpm --filter @privacy-proxy/agent exec vitest run src/__tests__/provider-adapters.test.ts --reporter=verbose"

# ─── AI-Powered Tests (require GEMINI_API_KEY) ───────
if [ -z "${GEMINI_API_KEY:-}" ]; then
  echo ""
  echo "  SKIP  AI-powered tests (GEMINI_API_KEY not set)"
  echo "         Set GEMINI_API_KEY in .env to run AI tests."
  echo ""
else
  run_suite "AI: Entity Detection + Round-Trip + Red Team + Quality + E2E" \
    "pnpm --filter @privacy-proxy/agent exec vitest run src/__tests__/ai-obfuscation.test.ts --reporter=verbose"
fi

# ─── Summary ─────────────────────────────────────────
echo ""
echo "═══════════════════════════════════════════════════"
echo "  TEST SUITE SUMMARY"
echo "═══════════════════════════════════════════════════"
echo ""
echo "  Passed: $PASS"
echo "  Failed: $FAIL"
echo "  Total:  $((PASS + FAIL))"
echo ""

if [ ${#ERRORS[@]} -gt 0 ]; then
  echo "  Failed suites:"
  for err in "${ERRORS[@]}"; do
    echo "    ✗ $err"
  done
  echo ""
fi

echo "  End time: $(date)"
echo "═══════════════════════════════════════════════════"
echo ""

if [ $FAIL -gt 0 ]; then
  exit 1
fi
