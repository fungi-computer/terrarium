import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { failureMessage } from "@fungi.computer/agar/errors";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { toast } from "@fungi.computer/caps/components/toaster";
import { Status } from "@fungi.computer/caps/components/status";
import {
  SettingsEmpty,
  SettingsGroup,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import {
  WORKBENCH_NOTICES,
  WebsiteChannels,
  type WebsiteChannelsCopy,
} from "@fungi.computer/tourtois/website-channels";
import { useSettings } from "../../settings.js";
import {
  channelsActions,
  type SettingsChannel,
} from "@fungi.computer/agar/settings/channels";
import { DiscordChannels as OwnDiscordChannels } from "@fungi.computer/tourtois/discord-channels";
import { discordApplicationsPort } from "./discord-applications.js";
import { DiscordChannels } from "./discord-channels.js";
import { agentsKey, listKey } from "./keys.js";
import { WebsiteAssistant } from "./website-assistant.js";
import { websiteOf, websitePort } from "./website-port.js";
import { HostLink } from "../shared/host-link.js";
import { ChannelAvailability } from "./channel-availability.js";
import { ChannelAccess } from "./outside-access.js";

function notifyDiscordFailure(message: string): void {
  toast.error(message, { toasterId: WORKBENCH_NOTICES, closeButton: true });
}

const channelTypeNames = {
  event: "Incoming events",
  discord: "Discord",
  email: "Email",
  game: "Game",
};

/** What a visitor can reach, for the shared Website view. */
const websiteCopy: WebsiteChannelsCopy = {
  intro: "Put a chat with one of your Agents on your own website.",
  cost: "Visitors' chats use this Team's credit.",
  visitors: (agentName) =>
    `A chat with ${agentName}. Visitors don’t sign in, and they see its replies. Team credit and message limits apply. A website spend cap applies only if you set one.`,
  reach: (agentName) =>
    `New channels start with chat only. The owner can change outside access below to open ${agentName}’s tools. Existing channels keep their previous access until the owner chooses. The address list limits where the chat appears, not who can call it directly.`,
};

/** The same on an Oyster you run yourself: no Team credit, one owner. */
const ownWebsiteCopy: WebsiteChannelsCopy = {
  intro: "Put a chat with one of your Agents on a website you run.",
  visitors: (agentName) =>
    `A chat with ${agentName}. Visitors don’t sign in, and they see its replies. Message limits apply to each visitor.`,
  reach: (agentName) =>
    `New channels start with chat only. Change outside access below to open ${agentName}’s tools. Existing channels keep their previous access until you choose. The address list limits where the chat appears, not who can call it directly.`,
};

/** An Agent that has not yet received a website's settings says so, with a retry. */
function DeliveryNotice({
  agentId,
  delivery,
}: {
  agentId: string;
  delivery: NonNullable<SettingsChannel["delivery"]>;
}) {
  const settings = useSettings();
  const cache = useQueryClient();
  const retry = useMutation({
    mutationFn: () => settings.run(channelsActions.retryDelivery, { agentId }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: listKey });
    },
    onError: (cause) => {
      toast.error(failureMessage("Couldn't retry delivery", cause), {
        toasterId: WORKBENCH_NOTICES,
        closeButton: true,
      });
    },
  });
  return (
    <div role="status">
      <p>
        {delivery.state === "pending"
          ? "Updating the Agent…"
          : "The Agent has not received these settings."}
      </p>
      {delivery.state === "failed" ? (
        <Button
          disabled={retry.isPending}
          onClick={() => {
            retry.mutate();
          }}
        >
          Retry delivery
        </Button>
      ) : null}
    </div>
  );
}

export function ChannelsPage({
  discordResult,
}: {
  /** What Discord answered when the person came back from adding the bot. */
  discordResult?: string | undefined;
}) {
  const settings = useSettings();
  const directory = useQuery({
    queryKey: listKey,
    retry: false,
    queryFn: ({ signal }) => settings.run(channelsActions.list, {}, { signal }),
  });
  const agents = useQuery({
    queryKey: agentsKey,
    queryFn: ({ signal }) =>
      settings.run(channelsActions.agents, {}, { signal }),
  });
  const port = useMemo(() => websitePort(settings), [settings]);
  const discord = settings.offers(channelsActions.discordSetup);
  const ownDiscord = settings.offers(channelsActions.discordApplications);
  const ownDiscordPort = useMemo(
    () => discordApplicationsPort(settings),
    [settings],
  );
  const otherTypes = Array.from(
    new Set([
      // Only a host with a page for them has incoming events to add.
      ...(directory.data?.addEventsUrl === undefined ? [] : ["event" as const]),
      ...(directory.data?.channels.flatMap(({ binding }) =>
        binding.selector.provider === "web" ||
        (discord && binding.selector.provider === "discord")
          ? []
          : [binding.selector.provider],
      ) ?? []),
    ]),
  );
  // Events run an Agent unattended, so only an owner or admin adds them.
  const addEvents =
    settings.identity.role === "Member"
      ? undefined
      : directory.data?.addEventsUrl;
  return (
    <WebsiteChannels
      port={port}
      copy={settings.identity.scope === "oyster" ? ownWebsiteCopy : websiteCopy}
      {...(settings.offers(channelsActions.createAssistant) && {
        assistant: (done, cancel) => (
          <WebsiteAssistant onCreated={done} onCancel={cancel} />
        ),
      })}
      siteWarning={(site) => {
        const channel = directory.data?.channels.find(
          ({ binding }) => binding.bindingId === site.bindingId,
        );
        return channel?.binding.unavailableReason === undefined ? null : (
          <ChannelAvailability binding={channel.binding} />
        );
      }}
      siteNotice={(site) => {
        const channel = directory.data?.channels.find(
          ({ binding }) => websiteOf(binding)?.bindingId === site.bindingId,
        );
        if (channel === undefined) return null;
        return (
          <>
            <ChannelAccess bindingId={site.bindingId} provider="web" />
            {channel.delivery === null ? null : (
              <DeliveryNotice
                agentId={site.agentId}
                delivery={channel.delivery}
              />
            )}
            {channel.pageUrl === undefined ? null : (
              <HostLink
                href={channel.pageUrl}
                label="Open website conversations"
                text="Conversations"
              />
            )}
          </>
        );
      }}
    >
      {discord ? (
        <DiscordChannels result={discordResult} notify={notifyDiscordFailure} />
      ) : null}
      {ownDiscord ? (
        <OwnDiscordChannels
          port={ownDiscordPort}
          bindingNotice={(binding) => (
            <ChannelAccess bindingId={binding.bindingId} provider="discord" />
          )}
        />
      ) : null}
      {directory.data && agents.data
        ? otherTypes.map((provider) => {
            const saved = directory.data.channels.filter(
              ({ binding }) => binding.selector.provider === provider,
            );
            return (
              <SettingsGroup
                key={provider}
                title={channelTypeNames[provider]}
                aside={
                  provider === "event" && addEvents !== undefined ? (
                    <HostLink
                      href={addEvents}
                      label="Add incoming events"
                      text="Add"
                    />
                  ) : undefined
                }
              >
                <DataList
                  density="compact"
                  aria-label={`Saved ${channelTypeNames[provider]} channels`}
                >
                  {saved.length === 0 ? (
                    <SettingsEmpty>
                      {addEvents === undefined
                        ? "None yet. An owner or admin can add them."
                        : "None yet. Another service can send your Agent an event."}
                    </SettingsEmpty>
                  ) : null}
                  {saved.map(({ binding, pageUrl }) => {
                    const agentName =
                      agents.data.agents.find(
                        (agent) => agent.agentId === binding.agentId,
                      )?.name ?? "Unavailable Agent";
                    return (
                      <SettingsRow
                        key={binding.bindingId}
                        title={agentName}
                        detailWrap={binding.unavailableReason !== undefined}
                        detail={
                          binding.unavailableReason ===
                          undefined ? undefined : (
                            <ChannelAvailability binding={binding} />
                          )
                        }
                        end={
                          <>
                            {provider === "event" || provider === "discord" ? (
                              <ChannelAccess
                                bindingId={binding.bindingId}
                                provider={provider}
                              />
                            ) : null}
                            <Status
                              appearance="chip"
                              size="compact"
                              label={
                                binding.lifecycle === "active"
                                  ? "Active"
                                  : "Paused"
                              }
                              tone={
                                binding.lifecycle === "active"
                                  ? "success"
                                  : "neutral"
                              }
                            />
                            {pageUrl === undefined ? null : (
                              <HostLink
                                href={pageUrl}
                                label={`Configure ${channelTypeNames[provider]} for ${agentName}`}
                                text="Configure"
                              />
                            )}
                          </>
                        }
                      />
                    );
                  })}
                </DataList>
              </SettingsGroup>
            );
          })
        : null}
    </WebsiteChannels>
  );
}
