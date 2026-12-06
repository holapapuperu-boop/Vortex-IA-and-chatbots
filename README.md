# VORTEX Engine & Platform

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**VORTEX** is a multi-tenant architecture for managing, configuring, and running customizable AI assistants across businesses without hardcoding separate bots for every client or niche.

Built with an **open-core** mindset to lower the barrier for small businesses and developers in Latin America, VORTEX separates assistant orchestration (**VORTEX Engine**), management and builder workflows (**VORTEX Platform**), and external messaging channels (**Integrations**).

---

## Architecture Overview

### 1. VORTEX Platform
The management and configuration layer where administrators and permitted client portals organize workspaces, assistants, knowledge bases, and workflows.

Core capabilities:
- Organization and multi-assistant management
- Guided and advanced **Assistant Builder** (with human-in-the-loop review before publishing AI-assisted drafts)
- Tool and automation configuration
- Testing, conversation monitoring, and usage/quota visibility

### 2. VORTEX Engine
A reusable, niche-agnostic runtime core responsible for executing assistants from structured configurations (`Assistant Configuration`).

Core responsibilities:
- Process incoming messages and interpret intents
- Route requests across AI providers (starting with **Google Gemini**, designed to support additional providers)
- Retrieve relevant context from knowledge bases
- Maintain isolated conversation state per assistant and user
- Apply system instructions, guardrails, and usage limits
- Validate and execute authorized backend tools (never trusting the model alone for permissions)

### 3. Integrations
Channel adapters that connect configured assistants to external touchpoints in a phased rollout:
1. **Web Chat**
2. **Official WhatsApp Cloud API**
3. **Additional channels & external services**

---

## Assistant Configuration

Assistants are driven by structured configurations rather than custom one-off code per business, including:
- Organization and assistant identifiers
- Name, description, and business niche/category
- Tone, personality, and behavioral instructions
- Knowledge base sources
- AI provider, model, and generation parameters
- Enabled tools, channels, permissions, and usage limits
- Configuration state and version history

---

## Security & Multi-Tenancy Principles

- **Strict tenant isolation:** Organization data and conversations remain separated across tenants.
- **Server-side enforcement:** Authorization, tool execution, and rate limits are enforced on the backend—never exposing private keys or admin credentials to the frontend.
- **Safe observability:** Error logging avoids leaking secrets or sensitive credentials.

---

## Project Status & Roadmap

Current focus is building the foundational runtime and configuration system in incremental, testable phases:

- [x] Initial platform baseline and project structure
- [ ] Core VORTEX Engine architecture and structured `Assistant Configuration`
- [ ] Multi-assistant execution tests over the shared Engine
- [ ] Platform + Engine integration and Assistant Builder workflows
- [ ] Versioning, testing, and monitoring tools
- [ ] Web Chat and WhatsApp Cloud API integrations

---

## Tech Stack

- **Frontend / Full-Stack:** Next.js, TypeScript, Tailwind CSS
- **Backend / Data & Auth:** Supabase (PostgreSQL / RLS), Node.js / messaging workers
- **AI Layer:** Pluggable provider architecture (Gemini first)

---

## Contributing & License

Contributions, issues, and architectural improvements are welcome as the open-core foundation evolves.

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
