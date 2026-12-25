import {
  SettingsRefusal,
  type SettingsAnswer,
  type SettingsClient,
} from "@fungi.computer/agar/settings";
import { defineIdFamily } from "@fungi.computer/cairn/id";
import type {
  AppPermissionsPort,
  PermissionSubmission,
} from "@fungi.computer/nacre/app-permissions";
import { appPermissionActions } from "@fungi.computer/nacre/app-permissions/settings-actions";

const requests = defineIdFamily({
  family: "settings-app-permission-request",
  version: 1,
  kinds: { request: { prefix: "request" } },
});

/** The host keeps this change to its own window. */
const isHostOnly = (cause: unknown) =>
  cause instanceof SettingsRefusal &&
  (cause.code === "own-access" || cause.code === "host-approved");

/** A question's end in the shared editor's words. */
const submissionOf = (answer: SettingsAnswer): PermissionSubmission => {
  switch (answer.outcome) {
    case "done":
      return "accepted";
    case "refused":
      return "refused";
    default:
      return answer.outcome;
  }
};

/**
 * The shared permission editor over the host's Settings. A change the host
 * keeps to itself goes to the host's window instead, at the same press.
 */
export function appPermissionsPort(
  settings: SettingsClient,
): AppPermissionsPort {
  const requestId = () => requests.request.generate();
  return {
    confirmsFullAccess: true,
    read: async (appKey) => {
      const read = await settings.run(appPermissionActions.read, { appKey });
      return read.kind === "permissions" ? read.page : "unavailable";
    },
    submit: async (appKey, pins, changes) => {
      const asked = { appKey, changes: [...changes] };
      try {
        const { result } = await settings.run(
          appPermissionActions.save,
          { ...asked, pins },
          { requestId: requestId() },
        );
        return result;
      } catch (cause) {
        if (!isHostOnly(cause)) throw cause;
        return submissionOf(
          await settings.ask(appPermissionActions.confirmPermissions, asked),
        );
      }
    },
    decide: async (appKey, pins, decision) => {
      try {
        return await settings.run(
          appPermissionActions.decideUpdate,
          { appKey, pins, decision },
          { requestId: requestId() },
        );
      } catch (cause) {
        if (!isHostOnly(cause)) throw cause;
        const answer = await settings.ask(appPermissionActions.confirmUpdate, {
          appKey,
          releaseId: decision.releaseId,
        });
        return {
          result: submissionOf(answer),
          reason: "reason" in answer ? answer.reason : null,
        };
      }
    },
  };
}
