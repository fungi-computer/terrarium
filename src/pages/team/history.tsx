import { teamActions } from "@fungi.computer/agar/settings/team";
import { Button } from "@fungi.computer/caps/components/button";
import { Select } from "@fungi.computer/caps/components/select";
import { SettingsGroup } from "@fungi.computer/tourtois/settings-item";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { roleNames } from "./role-names.js";
import { teamKeys } from "./keys.js";

type Entry<Action extends { output: z.ZodType<{ entries: unknown }> }> =
  z.output<Action["output"]>["entries"];
type TeamChange = Entry<typeof teamActions.teamHistory>[number];
type ChannelChange = Entry<typeof teamActions.channelHistory>[number];
type AdminChange = Entry<typeof teamActions.adminHistory>[number];
type Who = (userId: string) => string;

const teamKindLabels = new Map([
  ["team.created", "created the Team"],
  ["team.closed", "closed the Team"],
  ["team.renamed", "renamed the Team"],
  ["invitation.created", "invited someone"],
  ["invitation.revoked", "revoked an invitation"],
  ["invitation.accepted", "accepted an invitation"],
  ["membership.removed", "removed"],
  ["membership.left", "left the Team"],
  ["ownership.transferred", "transferred ownership to"],
]);
const channelNames = {
  web: "website chat",
  event: "incoming events",
  discord: "Discord",
} as const;
const channelVerbs = {
  created: "added a",
  updated: "changed the",
  "secret-replaced": "replaced the secret of the",
} as const;
const providerNames = new Map([
  ["anthropic", "Anthropic"],
  ["openai", "OpenAI"],
  ["openrouter", "OpenRouter"],
  ["openai-compatible", "OpenAI-compatible server"],
]);
const providerName = (provider: string) =>
  providerNames.get(provider) ?? provider;

function teamSentence(entry: TeamChange, who: Who): string {
  if (entry.kind === "team.address_changed")
    return `changed the Team address from @${entry.oldHandle ?? ""} to @${entry.newHandle ?? ""}`;
  if (entry.kind === "role.changed")
    return `changed ${who(entry.subjectUserId)} from ${entry.fromRole ? roleNames[entry.fromRole] : "no role"} to ${entry.toRole ? roleNames[entry.toRole] : "no role"}`;
  const label = teamKindLabels.get(entry.kind) ?? entry.kind;
  return entry.subjectUserId === entry.actorUserId ||
    entry.kind.startsWith("team.") ||
    entry.kind === "invitation.created" ||
    entry.kind === "invitation.revoked"
    ? label
    : `${label} ${who(entry.subjectUserId)}`;
}

const channelSentence = (entry: ChannelChange): string =>
  `${channelVerbs[entry.kind]} ${channelNames[entry.provider]} channel for ${entry.agentName ?? entry.agentId}`;

function adminSentence({ subject, what }: AdminChange): string {
  switch (what.kind) {
    case "app-permissions": {
      const app = what.appName ?? what.appId;
      if (what.change === "version")
        return `changed which version of ${app} runs`;
      if (what.change === "role") return `changed the default App to ${app}`;
      return `changed what ${app} may do`;
    }
    case "model-key-added":
      return `added the Team ${providerName(what.provider)} key “${what.label}”`;
    case "model-key-replaced":
      return `replaced the value of the Team key “${what.label}”`;
    case "model-key-removed":
      return `removed the Team ${providerName(what.provider)} key “${what.label}”`;
    case "model-default":
      if (what.source === null) return "cleared the Team's default models";
      return what.source === "platform"
        ? "set the Team to use Fungi models"
        : `set the Team to use its own key${what.model ? ` for ${what.model}` : ""}`;
    case "key-issued":
      return `issued the Team key ${what.name ? `“${what.name}”` : subject}`;
    case "key-changed":
      return `changed what the Team key ${what.name ? `“${what.name}”` : subject} may do`;
    case "key-revoked":
      return `revoked the Team key ${what.name ? `“${what.name}”` : subject}`;
  }
}

type Row = Readonly<{
  id: string;
  actorUserId: string;
  actorRole: keyof typeof roleNames;
  occurredAt: number;
  /** The Team key that made the change on the person's behalf. */
  viaKey?: string | null;
  change: string;
  /** The ids behind the names, shown in the row's title only. */
  ids: readonly string[];
}>;

/**
 * One change on one 32px line (44px under a touch pointer). A tap or click expands it to the whole
 * sentence, since touch has no hover to reveal the title.
 */
function HistoryRow({
  row,
  who,
}: {
  row: Row;
  who: (userId: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const role = roleNames[row.actorRole];
  const when = new Date(row.occurredAt);
  const date = when.toLocaleDateString();
  const shortDate = when.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  const via = row.viaKey ? ` via key “${row.viaKey}”` : "";
  const actor =
    row.actorUserId === "platform-provisioning"
      ? "Fungi"
      : who(row.actorUserId);
  const sentence = `${actor}${via} ${row.change}`;
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        title={[`${sentence} (${role} · ${date})`, ...row.ids].join("\n")}
        onClick={() => {
          setOpen((value) => !value);
        }}
        className={`flex w-full min-w-0 gap-sm text-left text-xs ${
          open
            ? "min-h-8 items-start py-xs pointer-coarse:min-h-(--caps-touch-target)"
            : "h-8 items-center pointer-coarse:h-(--caps-touch-target)"
        }`}
      >
        <span className={`min-w-0 flex-1 ${open ? "break-words" : "truncate"}`}>
          <span className="font-semibold">{actor}</span>
          {via} {row.change}
        </span>
        <span className="shrink-0 opacity-70">
          <span className="hidden sm:inline">
            {role} · {date}
          </span>
          <span className="sm:hidden">
            {open ? `${role} · ${shortDate}` : shortDate}
          </span>
        </span>
      </button>
    </li>
  );
}

const historyNames = ["team", "channels", "admin"] as const;
type HistoryName = (typeof historyNames)[number];
const histories = {
  team: {
    label: "Team",
    title: "Team changes",
    note: "Who changed roles, invitations and membership.",
  },
  channels: {
    label: "Channels",
    title: "Channel changes",
    note: "Who added or changed website chat, incoming events and Discord channels.",
  },
  admin: {
    label: "Permissions",
    title: "Permission and key changes",
    note: "Who changed App permissions, model keys and Team keys.",
  },
} as const satisfies Record<
  HistoryName,
  { label: string; title: string; note: string }
>;

/** One history: its newest changes, and the way to older ones. */
function HistoryList<Change>({
  name,
  read,
  show,
  who,
}: {
  name: HistoryName;
  read: (
    page: { cursor?: string },
    signal: AbortSignal,
  ) => Promise<{ entries: Change[]; nextCursor: string | null }>;
  show: (entry: Change) => Row;
  who: Who;
}) {
  const query = useInfiniteQuery({
    queryKey: teamKeys.history(name),
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      read(pageParam === "" ? {} : { cursor: pageParam }, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  const rows = query.data?.pages.flatMap((page) => page.entries.map(show));
  return (
    <>
      <LoadState name="This history" query={query} />
      {rows?.length === 0 ? (
        <p className="text-xs opacity-70">No changes yet.</p>
      ) : null}
      {rows === undefined || rows.length === 0 ? null : (
        <ul
          className="grid min-w-0 grid-cols-1"
          aria-label={histories[name].title}
        >
          {rows.map((row) => (
            <HistoryRow key={row.id} row={row} who={who} />
          ))}
        </ul>
      )}
      {query.hasNextPage ? (
        <Button
          variant="outline"
          size="xs"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Older changes
        </Button>
      ) : null}
    </>
  );
}

/** Team, channel and admin changes in one box, one history at a time. */
export function TeamHistory({ who }: { who: Who }) {
  const settings = useSettings();
  const [name, setName] = useState<HistoryName>("team");
  return (
    <SettingsGroup
      title="History"
      note={histories[name].note}
      padded
      aside={
        <span className="tourtois-settings-row-select">
          <Select
            aria-label="Which changes"
            value={name}
            onChange={(event) => {
              const { value } = event.currentTarget;
              setName(historyNames.find((item) => item === value) ?? "team");
            }}
          >
            {historyNames.map((item) => (
              <option key={item} value={item}>
                {histories[item].label}
              </option>
            ))}
          </Select>
        </span>
      }
    >
      {name === "team" ? (
        <HistoryList
          name={name}
          read={(page, signal) =>
            settings.run(teamActions.teamHistory, page, { signal })
          }
          show={(entry) => ({
            ...entry,
            change: teamSentence(entry, who),
            ids: [entry.actorUserId, entry.subjectUserId],
          })}
          who={who}
        />
      ) : name === "channels" ? (
        <HistoryList
          name={name}
          read={(page, signal) =>
            settings.run(teamActions.channelHistory, page, { signal })
          }
          show={(entry) => ({
            ...entry,
            change: channelSentence(entry),
            ids: [entry.actorUserId, entry.agentId],
          })}
          who={who}
        />
      ) : (
        <HistoryList
          name={name}
          read={(page, signal) =>
            settings.run(teamActions.adminHistory, page, { signal })
          }
          show={(entry) => ({
            ...entry,
            change: adminSentence(entry),
            ids: [
              entry.actorUserId,
              entry.subject,
              ...(entry.what.kind === "app-permissions"
                ? [entry.what.appId]
                : []),
            ],
          })}
          who={who}
        />
      )}
    </SettingsGroup>
  );
}
