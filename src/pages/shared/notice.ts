import { failureMessage } from "@fungi.computer/agar/errors";
import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { toast } from "@fungi.computer/caps/components/toaster";
import { WORKBENCH_NOTICES } from "@fungi.computer/tourtois/website-channels";

const options = { toasterId: WORKBENCH_NOTICES, closeButton: true };

/**
 * The setting owner's own sentence, or what the status means when it sent only
 * a code or broke down.
 */
export const refusalCause = ({
  message,
  status,
  statusCause,
}: SettingsRefusal) =>
  status < 500 && message.trim().includes(" ") ? message : statusCause;

/** What failed, then why, in one sentence. */
export const failed = (what: string, cause: unknown): string =>
  failureMessage(
    what,
    cause instanceof SettingsRefusal ? new Error(refusalCause(cause)) : cause,
  );

/** Every outcome is a toast, so no message moves a page's layout. */
export const notice = {
  done: (message: string) => {
    toast.success(message, options);
  },
  failed: (what: string, cause: unknown) => {
    toast.error(failed(what, cause), options);
  },
  /** The answer got lost, so nobody knows; never call that a failure. */
  unknown: (message: string) => {
    toast.error(message, options);
  },
};

/** Copy from a press; `name` says what was copied. */
export async function copyText(text: string, name: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    notice.done(`${name} copied.`);
  } catch (cause) {
    console.error("Copy failed", cause);
    notice.failed(`${name} couldn't be copied`, cause);
  }
}
