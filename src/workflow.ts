import { WorkflowEntrypoint, WorkflowStep, WorkflowEvent } from 'cloudflare:workers';
import { CLASSIFICATION_PROMPT, buildSocraticPrompt } from './prompts';
import type { UserState, ProblemClassification, CurrentProblem } from './durable-object';

interface Env {
  AI: Ai;
  USER_STATE: DurableObjectNamespace;
}

interface Params {
  sessionId: string;
  message: string;
  problemText?: string;
  attempt?: string;
}

export class TutorWorkflow extends WorkflowEntrypoint<Env, Params> {
  async run(event: WorkflowEvent<Params>, step: WorkflowStep) {
    const { sessionId, message, problemText } = event.payload;

    // ── Step 1: Load user state from Durable Object ──────────
    // This always runs first so subsequent steps know the user's
    // conversation history, current problem, and proficiency.
    const userState: UserState = await step.do('load-state', async () => {
      const id = this.env.USER_STATE.idFromName(sessionId);
      const stub = this.env.USER_STATE.get(id);
      // RPC: call getState() directly on the DO stub
      return await (stub as any).getState();
    });

    // ── Step 2: Classify problem (only if new problem submitted) ──
    // On follow-up messages within the same problem, we skip this
    // step entirely — the classification is already stored.
    let currentProblem = userState.currentProblem;

    if (problemText) {
      const classification: ProblemClassification = await step.do(
        'classify-problem',
        async () => {
          const result: any = await this.env.AI.run(
            '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
            {
              messages: [
                { role: 'system', content: CLASSIFICATION_PROMPT },
                { role: 'user', content: problemText },
              ],
            },
          );
          return parseClassification(result.response ?? '');
        },
      );

      currentProblem = {
        ...classification,
        description: problemText.slice(0, 500),
        hintLevel: 1,
      };

      // Persist classification to the DO
      await step.do('save-classification', async () => {
        const id = this.env.USER_STATE.idFromName(sessionId);
        const stub = this.env.USER_STATE.get(id);
        await (stub as any).setCurrentProblem(currentProblem);
      });
    }

    // ── Step 3: Decide hint level (pure logic, no I/O) ───────
    // Not wrapped in step.do() because it's deterministic and can't fail.
    // The Workflow determines the CEILING; the system prompt tells the
    // LLM to use the minimum level actually needed.
    const hintLevel = decideHintLevel(
      userState.conversationHistory.length,
      currentProblem?.pattern
        ? userState.patternProficiency[currentProblem.pattern]
        : undefined,
    );

    // ── Step 4: Generate Socratic response ───────────────────
    const response: string = await step.do('generate-response', async () => {
      const systemPrompt = buildSocraticPrompt(
        currentProblem,
        hintLevel,
        userState.patternProficiency,
      );

      const messages = [
        { role: 'system' as const, content: systemPrompt },
        ...userState.conversationHistory.map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.content,
        })),
        { role: 'user' as const, content: message },
      ];

      const result: any = await this.env.AI.run(
        '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        { messages },
      );

      return (result.response as string) ?? 'I had trouble generating a response. Could you try rephrasing?';
    });

    // ── Step 5: Save interaction to Durable Object ───────────
    await step.do('save-interaction', async () => {
      const id = this.env.USER_STATE.idFromName(sessionId);
      const stub = this.env.USER_STATE.get(id);
      await (stub as any).addMessage('user', message);
      await (stub as any).addMessage('assistant', response);
      await (stub as any).updateHintLevel(hintLevel);
    });

    return { response, hintLevel };
  }
}

// ── Helpers ────────────────────────────────────────────────

function parseClassification(raw: string): ProblemClassification {
  try {
    const match = raw.match(/\{[\s\S]*?\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      return {
        topic: parsed.topic || 'unknown',
        difficulty: parsed.difficulty || 'medium',
        pattern: parsed.pattern || 'unknown',
      };
    }
  } catch {
    // Fallback if AI response isn't valid JSON
  }
  return { topic: 'unknown', difficulty: 'medium', pattern: 'unknown' };
}

/**
 * Hint level escalates with turn count:
 *   turns 0-1 → L1 (questions only)
 *   turns 2-3 → L2 (nudge toward technique)
 *   turns 4-5 → L3 (name the pattern)
 *   turns 6+  → L4 (pseudocode skeleton)
 *
 * If the student historically struggles with this pattern
 * (< 30% solve rate), bump one level earlier.
 */
function decideHintLevel(
  conversationLength: number,
  patternStats?: { attempts: number; solves: number; totalHints: number },
): number {
  const turns = Math.floor(conversationLength / 2);

  let level = 1;
  if (turns >= 2) level = 2;
  if (turns >= 4) level = 3;
  if (turns >= 6) level = 4;

  // Escalate faster for weak patterns
  if (patternStats && patternStats.attempts > 0) {
    const solveRate = patternStats.solves / patternStats.attempts;
    if (solveRate < 0.3) {
      level = Math.min(level + 1, 4);
    }
  }

  return level;
}
