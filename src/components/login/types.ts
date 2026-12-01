/**
 * Shared types for the two-step login flow.
 *
 * The state machine is deliberately a typed union: the orchestrator
 * (LoginPage) is the only place allowed to move between states, so the
 * presentational steps stay dumb and fully driven by props.
 */

export type LoginStep = "tap" | "pin";

export type TapState = "idle" | "scanning" | "success" | "error";

export type PinState =
  | "empty"
  | "typing"
  | "complete"
  | "verifying"
  | "success"
  | "error"
  | "locked";

export type MessageTone = "info" | "error" | "success";

export interface LoginMessage {
  readonly text: string;
  readonly tone: MessageTone;
}

export const EMPTY_MESSAGE: LoginMessage = { text: "", tone: "info" };
