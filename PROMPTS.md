# PROMPTS.md — AI-Assisted Development Log

This document records the key prompts I used with Claude during development, showing how I used AI as an implementation assistant while driving the architecture and design decisions myself.

---

## Prompt 1: Architecture Specification & Sanity Check

The first and most important prompt. I wrote a full system specification before touching any code — the architecture, data model, Socratic behaviour rules, and tech stack. I then asked Claude to sanity-check it against how Cloudflare's services actually work, since I hadn't used Workers AI, Workflows, or Durable Objects before.

```
I'm building a Socratic LeetCode tutor on Cloudflare. Users paste a LeetCode problem + their
attempted solution (or describe where they're stuck). The tutor helps them solve it *without*
giving the answer. Progressive Socratic hints: probing questions first, then gentle nudges,
then pattern names, then pseudocode skeletons with `???` in the hard parts. Never the full
solution. Over sessions it remembers which patterns the user struggles with and calibrates
accordingly.

Must use all four required components:
  1. LLM → @cf/meta/llama-3.3-70b-instruct-fp8-fast on Workers AI (via Worker binding, NOT REST API)
  2. Workflow/coordination → Cloudflare Workflows + Durable Objects
  3. User input (chat) → React chat UI
  4. Memory/state → Durable Objects (per-user session)

Architecture:

Worker (API gateway): One endpoint POST /api/chat. Handles CORS, extracts session ID from
cookie (create one if missing), forwards to Workflow.

Workflow: Orchestrates a single user turn —
  1. Classify the problem (topic + difficulty + pattern, e.g. "two-pointer, medium, array")
  2. Load user state from their Durable Object (past problems, hint levels used, weak patterns)
  3. Decide appropriate hint level based on how long they've been stuck
  4. Call Llama 3.3 with a system prompt enforcing Socratic style
  5. Save the interaction to the DO
  6. Return the response

Durable Object (per-user state): Stores session ID, recent problems seen (last ~20) with
pattern/difficulty/outcome, pattern proficiency (per pattern: attempts, solves, avg hints
needed), current conversation history (last ~15 turns), current problem context.

The Llama 3.3 system prompt MUST enforce:
- NEVER give the full solution or runnable code
- Always ask probing questions before giving hints
- Hint levels escalate gradually:
  - L1 = a question that redirects thinking
  - L2 = suggest a data structure or technique class
  - L3 = name the pattern
  - L4 = pseudocode skeleton with ??? in the hard parts
  - Never beyond L4
- Encourage the user to type out their current reasoning before giving new hints
- Celebrate when they get it

Tech stack: TypeScript, Wrangler, Hono for the Worker router, React + Vite + Tailwind for
the frontend, Workers AI binding for Llama 3.3, Workflows + Durable Objects bindings.

Sanity-check my plan FIRST, before any code. If anything is wrong, suboptimal, or doesn't
match how Cloudflare services actually work (e.g. Workers vs Workflows for this use case,
DO scoping choices), push back now. I'd rather rewrite the spec than the code.

Before each major component, explain the design decision so I can defend it in an interview.
Don't over-engineer — this needs to work, deploy, and be defensible. Not production-grade.
```

**Key feedback from Claude that changed my design:**
- Workflows are async, not synchronous — the Worker has to create an instance and poll `instance.status()` until completion. I'd assumed they were like a synchronous function call.
- Serve the React frontend from the Worker via static asset hosting (`[assets]` binding) instead of a separate Pages deployment. Eliminates CORS entirely and simplifies to a single deploy.
- Classification should only run on the first message per problem, not every turn. Follow-ups reuse the stored classification.
- Reordered the Workflow: load state *first*, then conditionally classify. My original order had classify first, but you need the existing state to know if classification is even needed.

---

## Prompt 2: Scaffold, Build, and Verify

After the architecture was validated, I had Claude scaffold the full project — all config files, the Worker, Workflow, Durable Object, and frontend — then immediately build and test.

```
I've completed the setup steps (npm init, installed hono/wrangler/typescript, wrangler login,
frontend dependencies). Create all the project files now:

- wrangler.toml with all bindings (AI, DO, Workflow, Assets)
- Worker entry with Hono router, session cookie management, Workflow polling
- Durable Object class with methods for state management
- Workflow class with all 5 steps
- System prompts for classification and Socratic tutoring
- React frontend with problem input view and chat view
- All TypeScript and Vite config

Then build the frontend and run wrangler dev to verify the full pipeline works end-to-end.
```

**Result:** Full pipeline verified locally — Worker served the frontend, created a Workflow instance, classified a Two Sum problem, called Llama 3.3, and returned a Socratic L1 question. No answer leaked.

---

## Prompt 3: Prompt Engineering Iteration — Socratic Tutor Behaviour

After testing several conversations, I noticed the tutor would sometimes jump to naming the pattern too early. I refined the system prompt constraints.

```
The tutor is escalating hints too quickly. On turn 2 it's already naming the pattern (L3)
when it should still be at L1 (questions only). The hint level ceiling is being set correctly
by the Workflow, but the LLM isn't respecting the "use the MINIMUM level needed" instruction.

Strengthen the system prompt:
- Move the "ABSOLUTE RULES" to the very top, before any context
- Add explicit "You MUST NOT exceed L{n}" phrasing — the current version is too soft
- Add examples of good L1 responses so the model has concrete anchors
- Make the escalation instruction more directive: "Start at L1. Only move to L2 if the
  student has shown they are stuck after multiple attempts."
```

**What I learned:** LLMs respond better to explicit constraints ("You MUST NOT") placed early in the prompt than to soft guidance ("try to use the minimum level"). Adding concrete response examples for each level significantly improved adherence to the hint ceiling.

---

## Prompt 4: Frontend UX & Testing

Iterated on the chat interface after testing the initial version in the browser.

```
The chat UI works but needs a few adjustments:

- The problem input textarea needs placeholder text showing what a good input looks like
- Chat messages should use pre-wrap so code formatting is preserved in the tutor's responses
- Add a loading indicator while waiting for the Workflow to complete (3-8 seconds)
- The "New Problem" button should clear conversation history and reset to the problem
  input view
- Input box should send on Enter, use Shift+Enter for newlines

Keep it clean and minimal — the complexity should be in the backend, not the UI.
```

---

## Prompt 5: Deployment & Documentation

Final prompt to prepare for deployment and ensure the repo is submission-ready.

```
Prepare for deployment:

1. Make sure the build + deploy pipeline works: build the frontend with Vite, then
   wrangler deploy
2. Update README.md with clear instructions for both local development and deployment
3. Verify the deployed version works end-to-end — frontend loads, API responds,
   Durable Object persists state across page refreshes

The README should be concise but complete. Someone should be able to clone the repo
and have it running locally in under 5 minutes.
```
