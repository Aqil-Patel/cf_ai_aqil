# Socratic LeetCode Tutor

AI-powered LeetCode tutor that helps you solve problems through guided Socratic questioning — never giving the answer, always building understanding.

Built on Cloudflare Workers, Workers AI, Durable Objects, and Workflows.

## Architecture

- **Frontend**: React + Vite + Tailwind CSS, served as static assets from the Worker
- **API**: Cloudflare Worker with Hono router (`POST /api/chat`)
- **AI**: Llama 3.3 70B (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`) via Workers AI binding
- **State**: Durable Objects — one instance per user session, stores conversation history and pattern proficiency
- **Orchestration**: Cloudflare Workflows — multi-step pipeline (classify → load state → decide hint level → generate response → save)

## Prerequisites

- Node.js >= 18
- A Cloudflare account with Workers AI enabled
- Wrangler CLI (installed as a dev dependency)

## Local Development

```bash
# Install dependencies
npm install
cd frontend && npm install && cd ..

# Login to Cloudflare (opens browser)
npx wrangler login

# Build frontend
cd frontend && npx vite build && cd ..

# Start local dev server
npx wrangler dev
```

Open http://localhost:8787

### Frontend hot-reload (optional)

For faster frontend iteration, run Vite's dev server alongside the Worker:

```bash
# Terminal 1: Worker API
npx wrangler dev

# Terminal 2: Frontend with hot-reload
cd frontend && npx vite dev
```

Open http://localhost:5173 — Vite proxies `/api/*` to the Worker automatically.

## Deployment

```bash
cd frontend && npx vite build && cd ..
npx wrangler deploy
```

## How It Works

1. Paste a LeetCode problem and optionally your current attempt
2. The Workflow classifies the problem (topic, difficulty, algorithmic pattern)
3. Based on your conversation length and pattern proficiency, it sets a hint level ceiling (L1–L4)
4. The AI tutor uses Socratic questioning to guide you:
   - **L1**: Probing questions ("What's the time complexity of your approach?")
   - **L2**: Gentle nudges ("Have you considered a hash map?")
   - **L3**: Names the pattern ("This is a sliding window problem")
   - **L4**: Pseudocode skeleton with `???` blanks
5. It never gives the full solution
6. Over time, your Durable Object stores which patterns you struggle with and the tutor adjusts accordingly
