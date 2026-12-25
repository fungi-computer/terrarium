import { useRef } from "react";
import { newRequestId } from "./request-id.js";

type Pending<A> = Readonly<A & { requestId: string }>;

/** Keep what was asked and its id together, so a retry repeats that request. */
export function useReplayKey<A extends object>() {
  const pending = useRef<Pending<A> | null>(null);
  return {
    get current() {
      return pending.current;
    },
    begin(input: A): Pending<A> {
      pending.current ??= { ...input, requestId: newRequestId() };
      return pending.current;
    },
    clear(): void {
      pending.current = null;
    },
  };
}
