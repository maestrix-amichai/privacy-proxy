/**
 * Mock proprietary business data for testing the obfuscation engine.
 * Each scenario simulates a realistic enterprise use case with diverse entity types.
 */

export interface MockScenario {
  name: string;
  description: string;
  input: string;
  /** Proprietary data that MUST be obfuscated (should NOT appear in output) */
  sensitiveTerms: string[];
  /** Entity types expected to be detected */
  expectedTypes: string[];
}

// ─── Scenario 1: M&A Deal Memo ────────────────────────────────────────────────
export const maDealMemo: MockScenario = {
  name: 'M&A Deal Memo',
  description: 'Internal memo about a confidential acquisition target',
  input: `CONFIDENTIAL — Project Phoenix

To: Sarah Chen, VP of Corporate Development
CC: David Kowalski, CFO

We are moving forward with the acquisition of NovaTech Solutions (ticker: NVTS). Our due diligence team, led by James Whitfield at Goldman Sachs, has completed the preliminary review.

Key terms:
- Purchase price: $2.4B (representing a 35% premium over market)
- Target revenue: $480M ARR, growing at 42% YoY
- Key contact at target: Dr. Elena Vasquez, CTO (elena.vasquez@novatech.io)
- Expected close date: March 15, 2025
- Financing: $1.6B in cash, remainder in stock

Competitive analysis shows that our main competitor, Palantir Technologies, is also interested in NovaTech. We need to move quickly to preempt their bid. Our internal codename for this deal is "Project Phoenix."

The integration will be led by the Hyperion team in our Austin, TX office. Please direct all communications to deal-team@acmecorp.com or call the dedicated line at (512) 555-0147.

— Margaret Liu, CEO, Acme Corporation
   https://acmecorp.com/investor-relations`,
  sensitiveTerms: [
    'Sarah Chen', 'David Kowalski', 'NovaTech Solutions', 'NVTS',
    'James Whitfield', 'Goldman Sachs', 'Elena Vasquez', 'elena.vasquez@novatech.io',
    '$2.4B', '$480M', '$1.6B', 'Palantir Technologies', 'Project Phoenix',
    'Hyperion', 'deal-team@acmecorp.com', '(512) 555-0147', 'Margaret Liu',
    'Acme Corporation', 'https://acmecorp.com/investor-relations',
  ],
  expectedTypes: ['PERSON', 'ORG', 'FINANCIAL', 'EMAIL', 'PHONE', 'URL', 'PROJECT', 'DATE'],
};

// ─── Scenario 2: Product Launch Strategy ──────────────────────────────────────
export const productLaunch: MockScenario = {
  name: 'Product Launch Strategy',
  description: 'Internal product launch plan with competitive intelligence',
  input: `Subject: Project Titan — Q3 Launch Plan (INTERNAL ONLY)

From: Raj Patel, SVP Product
To: Emily Nakamura, Head of Marketing; Tom Reeves, Engineering Lead

We're on track to launch Project Titan (internally codenamed "Thunderbolt") on September 22, 2025. This positions us 3 months ahead of Microsoft's rumored "Copilot Studio v3" release.

Budget allocation:
- Engineering: $12.5M
- Marketing: $8.2M
- Sales enablement: $3.1M
- Total: $23.8M

Key differentiators vs Salesforce Einstein and Google Duet AI:
1. Our EdgeML technology processes data 4x faster
2. Our patent #US11,234,567 gives us exclusive rights to the "neural mesh" architecture
3. Pricing: $49/user/month (undercutting Salesforce by 40%)

Customer pilot participants:
- JPMorgan Chase (contact: Alex Kim, alex.kim@jpmorgan.com)
- Siemens AG (contact: Hans Mueller, +49 30 555 1234)
- Toyota Motor Corp

Beta feedback URL: https://titan-beta.acmecorp.internal/feedback
Marketing site preview: https://acmecorp.com/titan-preview

Meeting with our Bengaluru R&D center is scheduled for 08/15/2025.

— Raj Patel, raj.patel@acmecorp.com`,
  sensitiveTerms: [
    'Raj Patel', 'Emily Nakamura', 'Tom Reeves', 'Project Titan', 'Thunderbolt',
    'Copilot Studio v3', '$12.5M', '$8.2M', '$3.1M', '$23.8M',
    'Salesforce Einstein', 'Google Duet AI', 'EdgeML', '#US11,234,567',
    '$49', 'JPMorgan Chase', 'Alex Kim', 'alex.kim@jpmorgan.com',
    'Siemens AG', 'Hans Mueller', '+49 30 555 1234', 'Toyota Motor Corp',
    'https://titan-beta.acmecorp.internal/feedback', 'https://acmecorp.com/titan-preview',
    'raj.patel@acmecorp.com',
  ],
  expectedTypes: ['PERSON', 'ORG', 'PRODUCT', 'PROJECT', 'COMPETITOR', 'FINANCIAL', 'EMAIL', 'PHONE', 'URL', 'DATE'],
};

// ─── Scenario 3: HR Compensation Data ─────────────────────────────────────────
export const hrCompensation: MockScenario = {
  name: 'HR Compensation Data',
  description: 'Sensitive employee compensation and performance data',
  input: `RESTRICTED — Annual Compensation Review

Prepared for: Michelle Thompson, CHRO
Date: January 10, 2025

Executive compensation adjustments for FY2025:

1. Robert Hawkins (Chief Revenue Officer)
   - Current: $425,000 base + $850,000 target bonus
   - Proposed: $475,000 base + $950,000 target bonus
   - SSN reference: employee ID EMP-4821
   - Email: robert.hawkins@acmecorp.com

2. Lisa Park (VP Engineering)
   - Current: $380,000 base + $300,000 RSU vest
   - Proposed: $410,000 base + $400,000 RSU vest
   - Performance rating: Exceeds Expectations

3. Ahmed Hassan (Director of AI Research)
   - Retention risk: HIGH (competing offer from DeepMind)
   - Current: $350,000 base
   - Proposed: $420,000 base + $500,000 signing retention bonus
   - Contact: ahmed.hassan@acmecorp.com, (415) 555-0892

Total compensation budget impact: $2.3M increase YoY.
Board approval required for packages exceeding $1M total comp.

HR portal: https://hr.acmecorp.com/comp-review/2025
Meeting at our San Francisco headquarters on 01/15/2025.`,
  sensitiveTerms: [
    'Michelle Thompson', 'Robert Hawkins', 'Lisa Park', 'Ahmed Hassan',
    '$425,000', '$850,000', '$475,000', '$950,000', '$380,000', '$300,000',
    '$410,000', '$400,000', '$350,000', '$420,000', '$500,000', '$2.3M', '$1M',
    'robert.hawkins@acmecorp.com', 'ahmed.hassan@acmecorp.com', '(415) 555-0892',
    'DeepMind', 'EMP-4821', 'https://hr.acmecorp.com/comp-review/2025',
  ],
  expectedTypes: ['PERSON', 'FINANCIAL', 'EMAIL', 'PHONE', 'URL', 'ORG', 'DATE'],
};

// ─── Scenario 4: Technical Architecture Document ──────────────────────────────
export const technicalArchitecture: MockScenario = {
  name: 'Technical Architecture Document',
  description: 'Proprietary system architecture with infrastructure details',
  input: `Project: DataVault — Distributed Encryption Platform
Author: Dr. Wei Zhang, Principal Architect (wei.zhang@acmecorp.com)

Architecture Overview:
DataVault uses our proprietary ZeroLeak™ encryption protocol, developed in partnership with our cryptography team at MIT Lincoln Laboratory. The system runs on our Kubernetes cluster in AWS region us-east-1, behind the internal endpoint https://datavault-api.acme-internal.net.

Key components:
- KMS integration via our custom HSM appliance ("IronShield v3")
- Data pipeline processing $15M/day in financial transactions
- Real-time threat detection powered by our CortexAI engine
- Compliance: SOC2, HIPAA, FedRAMP authorized

Infrastructure costs: $780K/month (projected to reach $1.2M by Q4)

External dependencies:
- Hashicorp Vault (contact: support@hashicorp.com)
- Cloudflare WAF for perimeter defense
- Datadog for observability (dashboard: https://app.datadog.com/acme-datavault)

Next review meeting: February 28, 2025 with the security board.
Production deployment scheduled for 2025-03-01.

Approved by: Karen Blackwell, CISO
Office: 1600 Technology Drive, San Jose, CA 95110
Direct line: 408-555-0234`,
  sensitiveTerms: [
    'Wei Zhang', 'wei.zhang@acmecorp.com', 'DataVault', 'ZeroLeak',
    'MIT Lincoln Laboratory', 'https://datavault-api.acme-internal.net',
    'IronShield v3', '$15M', 'CortexAI', '$780K', '$1.2M',
    'support@hashicorp.com', 'https://app.datadog.com/acme-datavault',
    'Karen Blackwell', '408-555-0234',
  ],
  expectedTypes: ['PERSON', 'ORG', 'PRODUCT', 'INTERNAL_TERM', 'FINANCIAL', 'EMAIL', 'PHONE', 'URL', 'DATE'],
};

// ─── Scenario 5: Sales Pipeline Report ────────────────────────────────────────
export const salesPipeline: MockScenario = {
  name: 'Sales Pipeline Report',
  description: 'Quarterly sales data with customer names and deal values',
  input: `Q4 2024 Enterprise Sales Pipeline — CONFIDENTIAL

Prepared by: Jessica Rivera, VP Sales (jessica.rivera@acmecorp.com)

Top deals in pipeline:

1. Bank of America — Enterprise License
   - Deal value: $4.8M ARR
   - Champion: Michael Torres, SVP Technology
   - Contact: m.torres@bofa.com, (704) 555-0312
   - Competitor in deal: ServiceNow
   - Close probability: 75%
   - Expected close: December 20, 2024

2. Pfizer Inc — Research Platform
   - Deal value: $2.1M ARR
   - Champion: Dr. Sandra Lee
   - Contact: sandra.lee@pfizer.com
   - Competitor in deal: Palantir Foundry
   - Close probability: 60%

3. General Electric — Manufacturing AI
   - Deal value: $6.3M ARR
   - Champion: Chris Anderson, CTO
   - Contact: c.anderson@ge.com, +1-203-555-0456
   - Close probability: 40%

Total pipeline value: $28.5M
Weighted pipeline: $16.2M
Sales team headcount: 47 reps across Boston, Chicago, and London offices.

Dashboard: https://salesforce.acmecorp.com/pipeline/q4-2024
Next QBR: January 5, 2025`,
  sensitiveTerms: [
    'Jessica Rivera', 'jessica.rivera@acmecorp.com', 'Bank of America',
    '$4.8M', 'Michael Torres', 'm.torres@bofa.com', '(704) 555-0312',
    'ServiceNow', 'Pfizer Inc', '$2.1M', 'Sandra Lee', 'sandra.lee@pfizer.com',
    'Palantir Foundry', 'General Electric', '$6.3M', 'Chris Anderson',
    'c.anderson@ge.com', '+1-203-555-0456', '$28.5M', '$16.2M',
    'https://salesforce.acmecorp.com/pipeline/q4-2024',
  ],
  expectedTypes: ['PERSON', 'ORG', 'FINANCIAL', 'EMAIL', 'PHONE', 'URL', 'COMPETITOR', 'DATE'],
};

// ─── Scenario 6: AI Chat Prompt (slide deck request) ──────────────────────────
export const slideDeckRequest: MockScenario = {
  name: 'Slide Deck Request',
  description: 'User asking AI to build a presentation with proprietary data',
  input: `Create a 10-slide investor pitch deck for Acme Corporation's Series D fundraise.

Key data points to include:
- Founder: Margaret Liu (CEO since 2019)
- Revenue: $180M ARR, up from $95M last year (89% growth)
- Key customers: JPMorgan Chase, Toyota, Siemens, Bank of America
- Burn rate: $8.5M/month
- Runway: 18 months at current burn
- Valuation ask: $3.2B (pre-money)
- Lead investor conversations: Sequoia Capital, Andreessen Horowitz
- Competitor landscape: Palantir ($45B market cap), Snowflake ($65B), Databricks (private, $43B valuation)

Include our tagline "Intelligence Without Exposure" and reference our patent portfolio (14 patents, 8 pending). Our headquarters is at 500 Innovation Drive, Austin, TX 78701.

Send draft to margaret.liu@acmecorp.com and board@acmecorp.com by Friday.`,
  sensitiveTerms: [
    'Acme Corporation', 'Margaret Liu', '$180M', '$95M', 'JPMorgan Chase',
    'Toyota', 'Siemens', 'Bank of America', '$8.5M', '$3.2B',
    'Sequoia Capital', 'Andreessen Horowitz', 'Palantir', '$45B', 'Snowflake',
    '$65B', 'Databricks', '$43B', 'Intelligence Without Exposure',
    'margaret.liu@acmecorp.com', 'board@acmecorp.com',
  ],
  expectedTypes: ['PERSON', 'ORG', 'FINANCIAL', 'EMAIL', 'COMPETITOR'],
};

// ─── All scenarios ────────────────────────────────────────────────────────────
export const ALL_SCENARIOS: MockScenario[] = [
  maDealMemo,
  productLaunch,
  hrCompensation,
  technicalArchitecture,
  salesPipeline,
  slideDeckRequest,
];

/**
 * Mock AI responses that use tokens (simulating what a cloud AI would return).
 * These pair with the scenarios above to test de-obfuscation.
 */
export interface MockAIResponse {
  scenarioName: string;
  /** The AI prompt that was sent (with tokens, not originals) */
  obfuscatedPrompt: string;
  /** The AI response that uses the same tokens */
  aiResponse: string;
  /** After de-obfuscation, these terms MUST appear in the response */
  expectedDeobfuscatedTerms: string[];
}

export const mockAIResponses: MockAIResponse[] = [
  {
    scenarioName: 'M&A Summary',
    obfuscatedPrompt: 'Summarize the key risks of acquiring [ORG_001] for [FINANCIAL_001].',
    aiResponse: `Here is a risk assessment for the [ORG_001] acquisition at [FINANCIAL_001]:

1. **Valuation Risk**: The [FINANCIAL_001] price tag represents a significant premium. If [ORG_001]'s growth decelerates, the ROI timeline extends.

2. **Integration Risk**: Merging [ORG_001]'s engineering team with the acquirer's existing platform could face cultural and technical challenges.

3. **Competitive Risk**: The involvement of [ORG_002] as a competing bidder could drive the price higher.

4. **Regulatory Risk**: An acquisition of this size ([FINANCIAL_001]) may attract antitrust scrutiny.

Recommendation: Proceed with the bid but cap the walk-away price at [FINANCIAL_002].`,
    expectedDeobfuscatedTerms: ['NovaTech Solutions', '$2.4B'],
  },
  {
    scenarioName: 'Slide Deck Structure',
    obfuscatedPrompt: 'Create a 10-slide pitch deck outline for [ORG_001] raising at [FINANCIAL_001] valuation.',
    aiResponse: `# [ORG_001] Series D Pitch Deck

## Slide 1: Title
[ORG_001] — [CUSTOM_001]
Series D Fundraise | [FINANCIAL_001] Pre-Money Valuation

## Slide 2: The Problem
Enterprises leak sensitive data to AI providers every day.

## Slide 3: The Solution
[ORG_001]'s privacy proxy sits between users and AI, protecting data automatically.

## Slide 4: Traction
- [FINANCIAL_002] ARR (up from [FINANCIAL_003] last year)
- 89% YoY growth
- Key customers: [ORG_002], [ORG_003], [ORG_004], [ORG_005]

## Slide 5: Business Model
SaaS subscription: per-seat licensing with enterprise tiers.

## Slide 6: Market
$50B TAM in enterprise AI security. Growing 35% annually.

## Slide 7: Competitive Landscape
vs [ORG_006] ([FINANCIAL_004] market cap), [ORG_007] ([FINANCIAL_005]), [ORG_008] ([FINANCIAL_006] valuation)

## Slide 8: Team
Founded by [PERSON_001], CEO since 2019.

## Slide 9: Financials
- Burn rate: [FINANCIAL_007]/month
- Runway: 18 months
- Path to profitability in 24 months

## Slide 10: The Ask
Raising Series D at [FINANCIAL_001] pre-money. In conversations with [ORG_009] and [ORG_010].`,
    expectedDeobfuscatedTerms: [
      'Acme Corporation', '$3.2B', '$180M', '$95M', 'Margaret Liu',
      'JPMorgan Chase', 'Sequoia Capital', 'Andreessen Horowitz',
    ],
  },
  {
    scenarioName: 'Sales Analysis',
    obfuscatedPrompt: 'Analyze the win probability for the [ORG_001] deal worth [FINANCIAL_001].',
    aiResponse: `## Deal Analysis: [ORG_001] — [FINANCIAL_001] ARR

**Current Assessment:**
The [ORG_001] deal shows strong fundamentals with [PERSON_001] as champion at SVP level.

**Win Factors:**
- Executive sponsorship from [PERSON_001]
- Clear budget allocation for [FINANCIAL_001]
- Technical evaluation completed

**Risk Factors:**
- [ORG_002] is competing in this deal
- Procurement cycles at [ORG_001] typically run 45-60 days

**Recommendation:**
Schedule executive alignment meeting between your CEO and [PERSON_001] to accelerate close before [DATE_001].`,
    expectedDeobfuscatedTerms: ['Bank of America', '$4.8M', 'Michael Torres'],
  },
];
