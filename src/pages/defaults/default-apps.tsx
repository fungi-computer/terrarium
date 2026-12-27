import {
  addedAppRoles,
  defaultAppRoles,
  defaultsActions,
  type DefaultAppRole,
} from "@fungi.computer/agar/settings/defaults";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList, DataRow } from "@fungi.computer/caps/components/data-list";
import {
  SchemaForm,
  field,
  useSchemaForm,
  type SubmitResult,
} from "@fungi.computer/caps/form";
import { AppIcon } from "@fungi.computer/tourtois/app-icon";
import {
  SettingsGroup,
  SettingsPageHead,
} from "@fungi.computer/tourtois/settings-item";
import type {
  Accepted,
  Navigate,
} from "@fungi.computer/tourtois/settings-sections";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { ReactNode } from "react";
import * as z from "zod";
import { useSettings, type Settings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { failed } from "../shared/notice.js";

type Defaults = z.output<typeof defaultsActions.list.output>;

const defaultsQuery = (settings: Pick<Settings, "run">) =>
  queryOptions({
    queryKey: ["settings", "defaults"],
    queryFn: ({ signal }) => settings.run(defaultsActions.list, {}, { signal }),
  });

const roleLabels = {
  inbox: "Inbox",
  files: "Files",
  media: "Media",
  sessions: "Sessions",
  terminal: "Terminal",
  pages: "Pages",
  settings: "Settings",
  repositories: "Repositories",
  store: "Store",
} as const satisfies Record<DefaultAppRole, string>;

/** The mark a job shows while its App has none of its own, or nobody has it. */
const roleIcons = {
  inbox: "chat",
  files: "inkcap",
  media: "prints",
  sessions: "chat",
  terminal: "computer",
  pages: "read",
  settings: "settings",
  repositories: "bonsai",
  store: "browseBazaar",
} as const satisfies Record<DefaultAppRole, string>;

/**
 * Which App opens for each job, and which one draws the desktop. Every App
 * that can do a job can be chosen, ours or not.
 */
export function DefaultApps({
  onAccepted,
  onNavigate,
}: {
  onAccepted: Accepted;
  onNavigate: Navigate;
}) {
  const settings = useSettings();
  const client = useQueryClient();
  const defaults = useQuery(defaultsQuery(settings));
  const reload = () =>
    client.invalidateQueries({ queryKey: defaultsQuery(settings).queryKey });
  const changed = async () => {
    await reload();
    await onAccepted();
  };
  return (
    <section
      className="tourtois-settings-stack"
      aria-labelledby="tourtois-default-apps-heading"
    >
      <SettingsPageHead
        title="Default Apps"
        titleId="tourtois-default-apps-heading"
        intro="Choose which App fills each Team role."
      />
      {defaults.data === undefined ? (
        <LoadState name="Your Apps" query={defaults} />
      ) : (
        <>
          <SettingsGroup title="Team roles">
            <DataList
              className="tourtois-settings-role-list"
              density="compact"
              aria-label="Team roles"
            >
              {[
                ...defaultAppRoles,
                ...(defaults.data.added ? addedAppRoles : []),
              ].map((role) => (
                <RoleRow
                  key={role}
                  role={role}
                  defaults={defaults.data}
                  onChanged={changed}
                  onFailed={reload}
                />
              ))}
            </DataList>
          </SettingsGroup>
          {settings.offers(defaultsActions.chooseDesktop) ? (
            <Desktop
              desktop={defaults.data.desktop}
              onChanged={changed}
              onFailed={reload}
              onNavigate={onNavigate}
            />
          ) : null}
        </>
      )}
    </section>
  );
}

/** How a choice ended; `kept` keeps the old one, with why when it was refused. */
type Choice = "saved" | Readonly<{ kept: string | null }>;

/** One choice that saves as soon as the person picks something else. */
function ChoiceRow({
  label,
  icon,
  options,
  selected,
  onChoose,
  disabled = false,
}: {
  label: string;
  icon?: (chosen: string) => ReactNode;
  options: Readonly<Record<string, string>>;
  selected: string;
  onChoose: (value: string) => Promise<Choice>;
  disabled?: boolean;
}) {
  const choose = useMutation({ mutationFn: onChoose });
  // The icon follows a choice that is still being saved.
  const shown = choose.isPending ? choose.variables : selected;
  const schema = z.object({
    choice: z
      .string()
      .refine((value) => Object.hasOwn(options, value))
      .meta(
        field({
          label,
          kind: "select",
          layout: "row",
          icon: icon?.(shown),
          options,
        }),
      ),
  });
  const model = useSchemaForm({
    schema,
    defaultValues: { choice: selected },
    onSubmit: async ({
      choice,
    }): Promise<SubmitResult<{ choice: string }> | undefined> => {
      const ended = await choose.mutateAsync(choice);
      if (ended === "saved") return undefined;
      // The saved choice comes back before a refusal lands on the field.
      model.form.reset({ choice: selected });
      return ended.kept === null
        ? { kind: "saved", values: { choice: selected } }
        : { kind: "refused", fields: { choice: ended.kept } };
    },
  });
  return (
    <SchemaForm
      className="list-col-grow"
      model={model}
      disabled={disabled || choose.isPending}
      footer={null}
      onChange={() => {
        if (!model.form.state.isSubmitting) void model.submit();
      }}
    />
  );
}

function RoleRow({
  role,
  defaults,
  onChanged,
  onFailed,
}: {
  role: DefaultAppRole;
  defaults: Defaults;
  onChanged: () => Promise<void>;
  /** A failed change may have been saved all the same: show what holds now. */
  onFailed: () => Promise<void>;
}) {
  const settings = useSettings();
  const label = roleLabels[role];
  const candidates = defaults.apps.filter((app) => app.roles.includes(role));
  const chosen = { ...defaults.chosen, ...defaults.added };
  const selected = candidates.find(
    ({ surfaceId }) => surfaceId === chosen[role],
  );
  return (
    <DataRow className="tourtois-settings-field-row">
      <ChoiceRow
        key={selected?.surfaceId}
        label={label}
        icon={(chosen) => {
          const app = candidates.find(({ surfaceId }) => surfaceId === chosen);
          return (
            <AppIcon
              roles={app?.roles ?? [role]}
              icon={app?.icon ?? roleIcons[role]}
            />
          );
        }}
        selected={selected?.surfaceId ?? ""}
        disabled={
          candidates.length === 0 || !settings.offers(defaultsActions.choose)
        }
        options={
          candidates.length === 0
            ? { "": "No App available" }
            : {
                // Without this a lone App reads as already chosen.
                ...(selected === undefined && { "": "No App chosen" }),
                ...Object.fromEntries(
                  candidates.map(({ surfaceId, name }) => [surfaceId, name]),
                ),
              }
        }
        onChoose={async (surfaceId) => {
          if (surfaceId === "") return { kept: null };
          try {
            await settings.run(defaultsActions.choose, { role, surfaceId });
          } catch (cause) {
            await onFailed();
            return { kept: failed(`${label} was not changed`, cause) };
          }
          await onChanged();
          return "saved";
        }}
      />
    </DataRow>
  );
}

const standard = "standard";

function Desktop({
  desktop,
  onChanged,
  onFailed,
  onNavigate,
}: {
  desktop: Defaults["desktop"];
  onChanged: () => Promise<void>;
  /** A failed change may have been saved all the same: show what holds now. */
  onFailed: () => Promise<void>;
  onNavigate: Navigate;
}) {
  const settings = useSettings();
  const { current, approved, waiting } = desktop;
  const options = {
    [standard]: "Automatic (approved shell)",
    ...Object.fromEntries(
      approved.map(({ surfaceId, name }) => [surfaceId, name]),
    ),
    ...(current !== null &&
      !approved.some(({ surfaceId }) => surfaceId === current) && {
        [current]: `${current} (unavailable)`,
      }),
  };
  return (
    <SettingsGroup
      title="Team desktop"
      padded
      note="Tourtois is the platform default. Only an approved shell can open in its place."
    >
      <ChoiceRow
        key={current}
        label="Shell (full access)"
        selected={current ?? standard}
        options={options}
        onChoose={async (value) => {
          const answer = await settings.ask(defaultsActions.chooseDesktop, {
            surfaceId: value === standard ? null : value,
          });
          if (answer.outcome === "cancelled") return { kept: null };
          if (answer.outcome !== "done") {
            await onFailed();
            return { kept: answer.reason };
          }
          await onChanged();
          return "saved";
        }}
      />
      {waiting.map(({ appKey, name }) => (
        <Button
          key={appKey}
          size="xs"
          variant="outline"
          onClick={() => {
            onNavigate({
              category: "apps",
              appKey,
              section: "permissions",
            });
          }}
        >
          Approve {name}
        </Button>
      ))}
    </SettingsGroup>
  );
}
