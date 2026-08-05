import type { LlmContext, LlmPort, LlmReply } from "@library/shared";

/**
 * One scripted step: decide the reply from the context the LLM would see.
 * Steps are consumed one per turn, so every branch of the borrow/return flow
 * can be exercised deterministically in tests and CI.
 */
export type StubLlmStep = (context: LlmContext) => LlmReply;

export interface CreateStubLlmOptions {
  /** Preset steps, consumed one per turn. */
  readonly script?: readonly StubLlmStep[];
  /** Step used when the script is exhausted; defaults to a polite message. */
  readonly fallback?: StubLlmStep;
  /** Observer hook — captures each context the stub was called with. */
  readonly onTurn?: (context: LlmContext, index: number) => void;
}

/** The deterministic fake LLM behind the shared LlmPort seam (ADR 0009). */
export interface StubLlm extends LlmPort {
  readonly name: "stub-llm";
  /** How many turns the stub has answered so far (test assertions). */
  readonly turns: number;
}

/**
 * Creates a scriptable stub LLM implementing @library/shared's LlmPort.
 * With no script it always answers a closing message; with a script it plays
 * the preset steps in order, then falls back.
 */
export function createStubLlm(options: CreateStubLlmOptions = {}): StubLlm {
  const { script = [], fallback, onTurn } = options;
  let turns = 0;
  return {
    name: "stub-llm",
    get turns(): number {
      return turns;
    },
    async complete(context: LlmContext): Promise<LlmReply> {
      const index = turns;
      onTurn?.(context, index);
      turns += 1;
      const step = script[index];
      if (step !== undefined) {
        return step(context);
      }
      return fallback !== undefined
        ? fallback(context)
        : { kind: "message", text: "（stub）完成" };
    },
  };
}
