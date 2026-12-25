import type { SettingsQuestion } from "@fungi.computer/agar/settings";
import { useQueryClient } from "@tanstack/react-query";
import { useQuestion } from "../shared/use-question.js";
import { billingKey } from "./queries.js";

/**
 * Ask in the host's window, and read Billing again however it closed: what the
 * page says about charges is never a guess from the answer.
 */
export function useBillingQuestion<Input>(
  question: SettingsQuestion<Input>,
  failed: string,
  /** What to say once it is done, where the page itself doesn't show it. */
  done?: string,
) {
  const cache = useQueryClient();
  return useQuestion(question, {
    failed,
    done,
    onClosed: () => cache.invalidateQueries({ queryKey: billingKey() }),
  });
}
