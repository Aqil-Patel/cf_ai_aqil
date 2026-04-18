import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';

// Re-export classes so the Cloudflare runtime can instantiate them.
// wrangler.toml references these by class_name — they must be exported
// from the main entrypoint.
export { UserSession } from './durable-object';
export { TutorWorkflow } from './workflow';

interface Env {
  AI: Ai;
  USER_STATE: DurableObjectNamespace;
  TUTOR_WORKFLOW: Workflow;
  ASSETS: Fetcher;
}

const app = new Hono<{ Bindings: Env }>();

app.post('/api/chat', async (c) => {
  const { message, problemText, attempt } = await c.req.json<{
    message: string;
    problemText?: string;
    attempt?: string;
  }>();

  // Session cookie — each unique browser gets a UUID, which maps 1:1 to
  // a Durable Object instance. No auth needed for a demo; in production
  // you'd key by authenticated user ID instead.
  let sessionId = getCookie(c, 'session_id');
  if (!sessionId) {
    sessionId = crypto.randomUUID();
    setCookie(c, 'session_id', sessionId, {
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });
  }

  // Kick off the multi-step Workflow. Workflows are async/durable —
  // we create an instance, then poll until it completes.
  const instance = await c.env.TUTOR_WORKFLOW.create({
    params: { sessionId, message, problemText, attempt },
  });

  // Poll for completion (max ~30 seconds).
  // Each poll checks the workflow's status. Completed steps are cached
  // by the runtime, so if the AI call fails mid-flight, only the failed
  // step retries — not the whole pipeline.
  for (let i = 0; i < 60; i++) {
    const status = await instance.status();

    if (status.status === 'complete') {
      return c.json(status.output);
    }
    if (status.status === 'errored') {
      return c.json({ error: 'Something went wrong. Please try again.' }, 500);
    }

    await new Promise((r) => setTimeout(r, 500));
  }

  return c.json({ error: 'Request timed out. Please try again.' }, 504);
});

// Everything that isn't an API route: serve the React frontend.
// The ASSETS binding points at frontend/dist/ (built by Vite).
app.get('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
