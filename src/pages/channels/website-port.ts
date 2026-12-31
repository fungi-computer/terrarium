import type {
  WebsiteChannelsPort,
  WebsiteSite,
} from "@fungi.computer/tourtois/website-channels";
import { websiteSiteSchema } from "@fungi.computer/nacre/website-channels";
import type { Settings } from "../../settings.js";
import {
  channelsActions,
  type SettingsChannel,
} from "@fungi.computer/agar/settings/channels";

export function websiteOf(
  binding: SettingsChannel["binding"],
): WebsiteSite | null {
  return websiteSiteSchema.safeParse(binding).data ?? null;
}

/** This host's websites over the rail. */
export function websitePort(settings: Settings): WebsiteChannelsPort {
  return {
    scope: `settings:${settings.identity.scope}`,
    read: async () => {
      const [list, { agents }, { agents: createAgents }] = await Promise.all([
        settings.run(channelsActions.list, {}),
        settings.run(channelsActions.agents, {}),
        settings.run(
          channelsActions.agents,
          settings.identity.scope === "team" ? { hosted: true } : {},
        ),
      ]);
      return {
        embedOrigin: list.embedOrigin,
        missing: list.missing ?? { host: "cloudflare", chat: [], check: [] },
        agents,
        createAgents,
        sites: list.channels.flatMap(({ binding }) => {
          const site = websiteOf(binding);
          return site === null ? [] : [site];
        }),
      };
    },
    create: async (input, requestId) =>
      (
        await settings.run(
          channelsActions.createWebsite,
          {
            agentId: input.agentId,
            origins: [...input.origins],
            persona: input.persona,
          },
          { requestId },
        )
      ).binding,
    update: async (bindingId, expectedVersion, change) =>
      (
        await settings.run(channelsActions.updateWebsite, {
          bindingId,
          expectedVersion,
          ...change,
        })
      ).binding,
    // A host that keeps conversations on its own page links to it instead.
    ...(settings.offers(channelsActions.conversations) && {
      conversations: async ({ bindingId }) =>
        (await settings.run(channelsActions.conversations, { bindingId }))
          .conversations,
      transcript: ({ bindingId }, sessionId) =>
        settings.run(channelsActions.transcript, { bindingId, sessionId }),
    }),
  };
}
