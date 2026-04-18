import { DurableObject } from 'cloudflare:workers';

// ── Types ──────────────────────────────────────────────────

export interface ProblemClassification {
  topic: string;
  difficulty: string;
  pattern: string;
}

export interface CurrentProblem extends ProblemClassification {
  description: string;
  hintLevel: number;
}

export interface PatternStats {
  attempts: number;
  solves: number;
  totalHints: number;
}

export interface UserState {
  currentProblem: CurrentProblem | null;
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>;
  patternProficiency: Record<string, PatternStats>;
}

// ── Durable Object ─────────────────────────────────────────
//
// One instance per user session. The Cloudflare runtime routes requests
// to the right instance using the session ID as the DO name.
//
// Storage strategy: one key ("state") holds the full JSON blob.
// Simple and sufficient for the data sizes we're dealing with
// (~15 turns of conversation + a small proficiency map).

export class UserSession extends DurableObject {
  async getState(): Promise<UserState> {
    return (await this.ctx.storage.get<UserState>('state')) ?? {
      currentProblem: null,
      conversationHistory: [],
      patternProficiency: {},
    };
  }

  async setCurrentProblem(problem: CurrentProblem): Promise<void> {
    const state = await this.getState();
    state.currentProblem = problem;
    state.conversationHistory = []; // reset chat for new problem
    await this.ctx.storage.put('state', state);
  }

  async addMessage(role: 'user' | 'assistant', content: string): Promise<void> {
    const state = await this.getState();
    state.conversationHistory.push({ role, content });
    // Cap at ~15 turns (30 messages) to keep the context window reasonable
    if (state.conversationHistory.length > 30) {
      state.conversationHistory = state.conversationHistory.slice(-30);
    }
    await this.ctx.storage.put('state', state);
  }

  async updateHintLevel(level: number): Promise<void> {
    const state = await this.getState();
    if (state.currentProblem) {
      state.currentProblem.hintLevel = level;
      await this.ctx.storage.put('state', state);
    }
  }

  async recordOutcome(solved: boolean): Promise<void> {
    const state = await this.getState();
    if (!state.currentProblem) return;

    const pattern = state.currentProblem.pattern;
    if (!state.patternProficiency[pattern]) {
      state.patternProficiency[pattern] = { attempts: 0, solves: 0, totalHints: 0 };
    }
    state.patternProficiency[pattern].attempts++;
    if (solved) state.patternProficiency[pattern].solves++;
    state.patternProficiency[pattern].totalHints += state.currentProblem.hintLevel;

    await this.ctx.storage.put('state', state);
  }
}
