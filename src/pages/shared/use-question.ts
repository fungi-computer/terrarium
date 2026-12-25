import type {
  SettingsAnswer,
  SettingsQuestion,
} from "@fungi.computer/agar/settings";
import { useMutation } from "@tanstack/react-query";
import { useSettings } from "../../settings.js";
import { notice } from "./notice.js";

/** Ask the person in the host's own window, and say how it ended. */
export function useQuestion<Input>(
  question: SettingsQuestion<Input>,
  words: Readonly<{
    done?: string | undefined;
    failed: string;
    /** Reads the page's state again, also when the answer got lost. */
    onDone?: () => Promise<void>;
    /**
     * Runs however the window closed, also when the person cancelled;
     * without an answer when asking itself failed.
     */
    onClosed?: (answer: SettingsAnswer | undefined) => Promise<void>;
  }>,
) {
  const settings = useSettings();
  return useMutation({
    mutationFn: (input: Input) => settings.ask(question, input),
    onSuccess: async (answer) => {
      switch (answer.outcome) {
        case "cancelled":
          return;
        case "refused":
          notice.failed(words.failed, new Error(answer.reason));
          return;
        case "unconfirmed":
          notice.unknown(answer.reason);
          // It may have been saved, so the page reads it again.
          await words.onDone?.();
          return;
        case "done":
          if (words.done !== undefined) notice.done(words.done);
          await words.onDone?.();
      }
    },
    onError: async (cause) => {
      notice.failed(words.failed, cause);
      await words.onDone?.();
    },
    onSettled: (answer) => words.onClosed?.(answer),
  });
}
