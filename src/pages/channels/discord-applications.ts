import type { DiscordChannelsPort } from "@fungi.computer/tourtois/discord-channels";
import { channelsActions } from "@fungi.computer/agar/settings/channels";
import * as z from "zod";
import type { Settings } from "../../settings.js";

const addedApplication = z.object({ bindingId: z.string() });

/** The owner's own Discord applications over the rail. */
export const discordApplicationsPort = (
  settings: Settings,
): DiscordChannelsPort => ({
  scope: `settings:${settings.identity.scope}`,
  read: async () => {
    const { applications, ...held } = await settings.run(
      channelsActions.discordApplications,
      {},
    );
    return { ...held, bindings: applications };
  },
  add: {
    kind: "host",
    // The bot's token is typed in the host's window and stays there.
    ask: async () => {
      const answer = await settings.ask(
        channelsActions.addDiscordApplication,
        {},
      );
      if (answer.outcome === "refused" || answer.outcome === "unconfirmed")
        throw new Error(answer.reason);
      return answer.outcome === "done"
        ? addedApplication.parse(answer.result).bindingId
        : null;
    },
  },
  update: async (bindingId, expectedVersion, { lifecycle }) => {
    if (lifecycle === undefined)
      throw new Error("Only pausing and resuming works here.");
    const { application } = await settings.run(
      channelsActions.setDiscordApplicationLifecycle,
      { bindingId, expectedVersion, lifecycle },
    );
    return application;
  },
  registerCommands: (bindingId) =>
    settings.run(channelsActions.registerDiscordCommands, { bindingId }),
  conversations: async ({ bindingId }) =>
    (await settings.run(channelsActions.discordConversations, { bindingId }))
      .conversations,
  transcript: ({ bindingId }, sessionId) =>
    settings.run(channelsActions.discordTranscript, { bindingId, sessionId }),
  undelivered: async ({ bindingId }) =>
    (await settings.run(channelsActions.discordUndelivered, { bindingId }))
      .undelivered,
});
