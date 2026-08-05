import { LLM_ALLOWLIST, type LlmCommandChoice, type LlmCommandName } from "@library/shared";
import type { CommandDispatchContext, CommandOutcome, CommandRunContext, SessionState } from "./types";

/** One allowlisted command: a guard and an executor (ADR 0009). */
export interface RegisteredCommand {
  /** Whether the command may be chosen right now, given the session. */
  readonly guard: (session: SessionState) => boolean;
  /** Executes the command; may mutate the session and read the db. */
  readonly run: (ctx: CommandRunContext) => CommandOutcome;
}

/**
 * The command registry — the enforcement point of the allowlist (AC1). The
 * turn loop never calls a command directly: it asks the registry to dispatch,
 * and the registry refuses anything that was never registered.
 */
export interface CommandRegistry {
  /** Adds a command to the allowlist. Throws on duplicate registration. */
  register(name: LlmCommandName, command: RegisteredCommand): void;
  /** The registered command, or undefined when the name is not allowlisted. */
  lookup(name: LlmCommandName): RegisteredCommand | undefined;
  /** Allowlisted commands whose guards pass, in canonical allowlist order. */
  available(session: SessionState): LlmCommandName[];
  /** Dispatches one typed choice; refused/unavailable/ok/error. */
  dispatch(choice: LlmCommandChoice, ctx: CommandDispatchContext): CommandOutcome;
}

export function createCommandRegistry(): CommandRegistry {
  const commands = new Map<LlmCommandName, RegisteredCommand>();
  return {
    register(name, command) {
      if (commands.has(name)) {
        throw new Error(`命令「${name}」已注册，白名单不允许重复`);
      }
      commands.set(name, command);
    },
    lookup(name) {
      return commands.get(name);
    },
    available(session) {
      return LLM_ALLOWLIST.filter((name) => commands.get(name)?.guard(session) ?? false);
    },
    dispatch(choice, ctx) {
      const name = choice.command;
      const command = commands.get(name);
      if (command === undefined) {
        return {
          kind: "refused",
          command: name,
          message: `命令「${name}」不在白名单内，已拒绝执行`,
        };
      }
      if (!command.guard(ctx.session)) {
        return {
          kind: "unavailable",
          command: name,
          reason: "guard",
          message: `命令「${name}」当前不可用（前置条件未满足）`,
        };
      }
      return command.run({ ...ctx, choice });
    },
  };
}
