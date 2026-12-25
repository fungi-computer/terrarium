import { startWithoutDatabaseMessage } from "@fungi.computer/agar/computer-contracts";
import { AppError } from "@fungi.computer/agar/errors";
import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { ComputerCreditRefused } from "@fungi.computer/tourtois/oyster-computers";
import { refusalCause } from "../shared/notice.js";

const known = new Map([
  ["computer_unresponsive", " stopped responding. Use Restart."],
  [
    "save_failed",
    "'s files could not be saved. It is still running. Saving is tried again, and it stops once every file is saved.",
  ],
  ["stop_failed", " did not stop. Press Stop again."],
]);

/** Why a Computer didn't do what was asked, for the person who asked. */
function computerFailure(name: string, cause: unknown): Error {
  if (!(cause instanceof SettingsRefusal))
    return cause instanceof Error
      ? cause
      : new Error("We don't know why. Try again");
  const words = known.get(cause.code ?? "");
  if (words !== undefined) return new Error(name + words, { cause });
  if (cause.status === 402)
    return new ComputerCreditRefused(refusalCause(cause), { cause });
  if (cause.status === 409)
    return new Error(
      `${name} is busy starting or finishing work. Try again in a moment.`,
      { cause },
    );
  return new Error(refusalCause(cause), { cause });
}

/** Run one change; a refusal comes back as a sentence that stands alone. */
export async function refusalWords<Result>(
  name: string,
  run: () => Promise<Result>,
): Promise<Result> {
  try {
    return await run();
  } catch (cause) {
    throw computerFailure(name, cause);
  }
}

/** Run a Start; it also says when our own database is why it failed. */
export async function startWords<Result>(
  run: () => Promise<Result>,
): Promise<Result> {
  try {
    return await run();
  } catch (cause) {
    const reason =
      cause instanceof SettingsRefusal
        ? cause.code
        : cause instanceof AppError
          ? cause.reason
          : undefined;
    throw reason === "database_unavailable"
      ? new Error(startWithoutDatabaseMessage, { cause })
      : computerFailure("The Computer", cause);
  }
}
