# Privacy Proxy: Use Frontier AI Without Leaking Your Data

**We built a privacy layer that sits between your apps and AI providers — and the AI never sees your real data.**

---

Every day, enterprises send confidential data to cloud AI: M&A deal terms, employee salaries, customer lists, product roadmaps, source code. The AI is useful — but the data exposure is a compliance nightmare.

Privacy Proxy solves this. It's an intelligent proxy that intercepts every AI request, automatically detects and replaces sensitive data with opaque tokens, forwards the sanitized request to the AI, then restores the original data in the response before the user sees it. The cloud AI does its job — it just never learns who your customers are, what your revenue is, or what your next acquisition target is called.

## How It Works

```
Your App  →  Privacy Proxy (local)  →  Cloud AI (OpenAI, Anthropic, Gemini)
   ↑              ↓                           ↓
   ←──── de-obfuscated response ←──── response with tokens
```

**Step 1**: Point your app to `localhost:8787` instead of `api.openai.com`. One config change.

**Step 2**: The local agent runs a detection pass — powered by a local LLM (Ollama) that identifies people's names, company names, financial figures, emails, phone numbers, URLs, project codenames, competitor names, and internal terminology. Every detected entity gets replaced with an opaque token like `[PERSON_001]` or `[FINANCIAL_003]`.

**Step 3**: The obfuscated request goes to the cloud AI. The AI generates its response using the tokens. Privacy Proxy swaps the tokens back to real values before returning the response to the user.

The user gets a fully useful AI response. The cloud provider's logs contain nothing identifiable.

## What We Tested

We ran the system against four real-world enterprise scenarios:

| Scenario | Sensitive Items | Detection Rate | Red Team Score |
|----------|----------------|----------------|----------------|
| M&A Deal Memo | 17 entities (names, financials, emails, phones) | **100%** | **10/10** |
| HR Compensation Data | 16 entities (salaries, SSNs, personal contacts) | **100%** | **10/10** |
| Sales Pipeline Report | 15 entities (customer names, deal values, contacts) | **100%** | **10/10** |
| Investor Pitch Deck | 17 entities (valuations, investor names, competitors) | **100%** | **10/10** |

**100% detection across 65 sensitive data points.** Every email, phone number, dollar amount, person name, company name, and URL was caught and tokenized.

We then had a separate AI agent act as an adversarial red team — examining the obfuscated text and attempting to extract any proprietary information. Across all four scenarios, the red team agent found **zero leaks** and scored the obfuscation 10/10.

A quality analysis agent confirmed that the obfuscated text remains coherent and usable by AI (9-10/10 across all metrics), and that the round-trip (obfuscate → AI response → de-obfuscate) restores the original text with **100% fidelity**.

## End-to-End Demo

We sent this to the AI through Privacy Proxy:

> *"Summarize the key risks of our $2.4B acquisition of NovaTech Solutions. The deal is led by Sarah Chen with James Whitfield at Goldman Sachs advising. Our main competitor Palantir Technologies is also bidding."*

What the AI actually received:

> *"Summarize the key risks of our [FINANCIAL_001] acquisition of [ORG_001]. The deal is led by [PERSON_004] with [PERSON_003] at [PERSON_002] advising. Our main competitor [PERSON_001] is also bidding."*

The AI generated a substantive risk analysis using the tokens. Privacy Proxy replaced the tokens back, and the user received a fully contextualized response mentioning NovaTech Solutions, $2.4B, and Palantir by name — without any of those terms ever reaching the cloud.

## Architecture

- **13 entity types**: Person, Org, Product, Project, Competitor, Internal Term, Financial, Geography, Email, Phone, URL, Date, Custom
- **3 AI providers**: OpenAI, Anthropic, Google Gemini — with a pluggable adapter interface
- **3 operating modes**: Fully local (standalone), cloud-connected (team sync), cloud-only (no agent)
- **Real-time streaming**: SSE de-obfuscation for streaming AI responses
- **Team features**: Shared keyword database, audit trail, obfuscation policies, role-based access
- **Enterprise ready**: SSO/SAML, Docker deployment, compliance reporting, admin dashboard

## What's Next

- Browser extension for intercepting AI web apps (ChatGPT, Claude, Gemini)
- Image/document modality support (obfuscate text in uploaded documents)
- Custom fine-tuned detection models for industry-specific data (healthcare, legal, financial)
- SOC 2 Type II certification

---

*Privacy Proxy is open for early access. If your team uses AI and handles sensitive data — that's everyone — reach out.*
