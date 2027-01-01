import { Fragment, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as z from "zod";
import { failureMessage } from "@fungi.computer/agar/errors";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import {
  SettingsGroup,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import { FormFooter } from "@fungi.computer/caps/components/field";
import { SchemaForm, field, useSchemaForm } from "@fungi.computer/caps/form";
import { requestIds } from "@fungi.computer/tourtois/team-directory";
import { useSettings } from "../../settings.js";
import {
  channelsActions,
  type SettingsDiscordChannel,
  type SettingsDiscordSetup,
} from "@fungi.computer/agar/settings/channels";
import { OUTSIDE_INSTRUCTIONS_NOTICE } from "@fungi.computer/agar/settings";
import { agentsKey, creationAgentsKey, discordKey, listKey } from "./keys.js";
import { ChannelAvailability } from "./channel-availability.js";
import { ChannelAccess } from "./outside-access.js";
import { DiscordAnswers, DiscordFollow } from "./discord-follow.js";

const snowflake = z.string().regex(/^[0-9]{17,20}$/u, "Enter a Discord ID.");
const callbackErrors = {
  installation_required:
    "Discord setup expired or was revoked. Start setup again.",
  guild_admin_required:
    "Your Discord account no longer manages this server. Check your server permissions.",
  session_expired:
    "Your Fungi session expired. Sign in again to connect Discord.",
  session_not_fresh: "Sign in again before connecting Discord.",
  owner_unavailable:
    "Fungi could not verify the Team owner. Try again in a minute.",
  denied: "Only the current Team owner can connect this Discord server.",
  invalid_flow:
    "Discord setup could not verify your session. Start setup again.",
  access_denied: "Discord setup was cancelled.",
  provider_timeout: "Discord timed out during setup. Start setup again.",
  provider_unavailable:
    "Discord is unavailable right now. Try setup again in a minute.",
  provider_rejected:
    "Discord refused the installation. Check your server permissions.",
  invalid_provider_response:
    "Discord returned an invalid installation response. Try setup again.",
};
/** The plain words for one of Discord setup's own refusals, if it is one. */
function setupRefusal(code: string | null | undefined): string | undefined {
  return Object.entries(callbackErrors).find(([known]) => known === code)?.[1];
}
function DiscordBindingForm({
  setup,
  done,
  notify,
}: Readonly<{
  setup: SettingsDiscordSetup;
  done: () => void;
  notify: (message: string) => void;
}>) {
  const settings = useSettings();
  const agents = useQuery({
    queryKey: creationAgentsKey,
    queryFn: () => settings.run(channelsActions.agents, { hosted: true }),
  });
  const cache = useQueryClient();
  const guilds = useMemo(
    () =>
      setup.installations.filter(
        (guild) => guild.applicationId === setup.applicationId,
      ),
    [setup],
  );
  const schema = useMemo(
    () =>
      z.object({
        agentId: z
          .string()
          .min(1, "Choose an Agent.")
          .meta(
            field({
              label: "Agent",
              kind: "select",
              options: Object.fromEntries(
                (agents.data?.agents ?? []).map((agent) => [
                  agent.agentId,
                  agent.name,
                ]),
              ),
            }),
          ),
        guildId: snowflake.meta(
          field({
            label: "Server",
            kind: "select",
            options: Object.fromEntries(
              guilds.map((guild) => [guild.guildId, guild.name]),
            ),
          }),
        ),
        channelId: snowflake.meta(field({ label: "Channel ID" })),
      }),
    [agents.data, guilds],
  );
  const model = useSchemaForm({
    schema,
    defaultValues: {
      agentId: agents.data?.agents[0]?.agentId ?? "",
      guildId: guilds[0]?.guildId ?? "",
      channelId: "",
    },
    onSubmit: async (values) => {
      try {
        await settings.run(channelsActions.connectDiscordChannel, values, {
          requestId: requestIds.request.generate(),
        });
        await cache.invalidateQueries({ queryKey: listKey });
        done();
        return { kind: "saved" };
      } catch (cause) {
        notify(failureMessage("Couldn't connect Discord", cause));
        return { kind: "refused" };
      }
    },
  });
  return (
    <SchemaForm
      aria-label="Connect Discord channel"
      model={model}
      footer={
        <FormFooter divider={false}>
          <p className="text-sm">{OUTSIDE_INSTRUCTIONS_NOTICE}</p>
          <Button
            type="submit"
            disabled={guilds.length === 0 || !agents.data?.agents.length}
          >
            Connect channel
          </Button>
        </FormFooter>
      }
    />
  );
}

/** Hosted token-only setup follows its host switch; shared setup is separate. */
export function DiscordChannels({
  result,
  notify,
}: Readonly<{
  result: string | undefined;
  notify: (message: string) => void;
}>) {
  const settings = useSettings();
  const cache = useQueryClient();
  const setup = useQuery({
    queryKey: discordKey,
    retry: false,
    queryFn: ({ signal }) =>
      settings.run(channelsActions.discordSetup, {}, { signal }),
  });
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
  const [connecting, setConnecting] = useState(result === "connected");
  useEffect(() => {
    if (result === undefined || result === "connected") return;
    notify(
      setupRefusal(result) ??
        "Discord setup returned an invalid result. Start setup again.",
    );
  }, [result, notify]);
  useEffect(() => {
    if (setup.error)
      notify(failureMessage("Couldn't load Discord setup", setup.error));
  }, [setup.error, notify]);
  const pause = useMutation({
    mutationFn: ({
      bindingId,
      authorityVersion,
      lifecycle,
    }: SettingsDiscordChannel["binding"]) =>
      settings.run(channelsActions.setDiscordLifecycle, {
        bindingId,
        expectedVersion: authorityVersion,
        lifecycle: lifecycle === "active" ? "suspended" : "active",
      }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: listKey });
    },
    onError: (cause) => {
      notify(failureMessage("Couldn't update Discord channel", cause));
    },
  });
  const ask = useMutation({
    mutationFn: (
      question:
        | typeof channelsActions.connectDiscord
        | typeof channelsActions.connectOwnBot
        | Readonly<{ bindingId: string }>,
    ) =>
      "bindingId" in question
        ? settings.ask(channelsActions.disconnectDiscordBot, question)
        : settings.ask(question, {}),
    onSuccess: async (answer) => {
      if (answer.outcome === "refused" || answer.outcome === "unconfirmed")
        notify(answer.reason);
      // An unconfirmed change may have happened: read again either way.
      await Promise.all([
        cache.invalidateQueries({ queryKey: discordKey }),
        cache.invalidateQueries({ queryKey: listKey }),
      ]);
    },
    onError: (cause) => {
      notify(failureMessage("Couldn't start Discord setup", cause));
    },
  });
  const data = setup.data?.setup;
  if (!data) return null;
  const shared = data.installations.some(
    (guild) => guild.applicationId === data.applicationId,
  );
  const saved = (directory.data?.channels ?? []).flatMap(
    ({ binding, guestRoom }) =>
      binding.selector.provider === "discord"
        ? [
            {
              ...binding,
              selector: binding.selector,
              tokenLimitReached:
                guestRoom?.tokensToday !== undefined &&
                binding.spend !== undefined &&
                guestRoom.tokensToday >= binding.spend.tokensPerDay,
            },
          ]
        : [],
  );
  return (
    <SettingsGroup
      title="Discord"
      note="Let people in your server talk to a Team Agent. New channels start with chat only; change outside access after connecting. Existing channels keep their previous access until you choose."
      aside={
        data.applicationId === undefined ? undefined : (
          <Button
            size="xs"
            disabled={ask.isPending}
            onClick={() => {
              ask.mutate(channelsActions.connectDiscord);
            }}
          >
            Add to Discord
          </Button>
        )
      }
    >
      <DataList density="compact" aria-label="Saved Discord channels">
        {saved.map((binding) => (
          <Fragment key={binding.bindingId}>
            <SettingsRow
              detailWrap={
                binding.unavailableReason !== undefined ||
                binding.tokenLimitReached
              }
              icon={
                <span
                  className={`size-1.5 shrink-0 rounded-full ${binding.lifecycle === "active" ? "bg-success" : "bg-base-content/40"}`}
                />
              }
              title={`${binding.selector.botName ? `${binding.selector.botName} · ` : ""}${
                binding.selector.guildName ??
                data.installations.find(
                  (guild) => guild.guildId === binding.selector.guildId,
                )?.name ??
                "Discord"
              } / #${binding.selector.channelName ?? binding.selector.channelId}`}
              detail={
                <>
                  {agents.data?.agents.find(
                    (agent) => agent.agentId === binding.agentId,
                  )?.name ?? "Unavailable Agent"}
                  <ChannelAvailability binding={binding} />
                  {binding.tokenLimitReached ? (
                    <span role="status" className="block">
                      Token limit reached for today.
                    </span>
                  ) : null}
                </>
              }
              end={
                // Takes its own line where the window is narrow.
                <span className="tourtois-settings-row-form">
                  {data.following ? <DiscordFollow binding={binding} /> : null}
                  <ChannelAccess
                    bindingId={binding.bindingId}
                    provider="discord"
                  />
                  {!data.following ||
                  binding.selector.applicationId === undefined ? null : (
                    <Button
                      size="xs"
                      variant="ghost-destructive"
                      disabled={ask.isPending}
                      onClick={() => {
                        ask.mutate({ bindingId: binding.bindingId });
                      }}
                    >
                      Remove
                    </Button>
                  )}
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={pause.isPending}
                    onClick={() => {
                      pause.mutate(binding);
                    }}
                  >
                    {binding.lifecycle === "active" ? "Pause" : "Resume"}
                  </Button>
                </span>
              }
            />
            {data.following ? <DiscordAnswers binding={binding} /> : null}
          </Fragment>
        ))}
      </DataList>
      <div className="tourtois-settings-group-body flex flex-wrap gap-sm">
        {shared ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              setConnecting(!connecting);
            }}
          >
            Connect a channel
          </Button>
        ) : null}
        {!data.following ? null : (
          <Button
            size="xs"
            variant="outline"
            disabled={ask.isPending}
            onClick={() => {
              ask.mutate(channelsActions.connectOwnBot);
            }}
          >
            Use your own bot
          </Button>
        )}
      </div>
      {connecting && shared ? (
        <DiscordBindingForm
          setup={data}
          notify={notify}
          done={() => {
            setConnecting(false);
          }}
        />
      ) : null}
    </SettingsGroup>
  );
}
