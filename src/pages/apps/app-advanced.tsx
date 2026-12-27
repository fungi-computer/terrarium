import { sellingActions } from "@fungi.computer/agar/settings/selling";
import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { ActionRow } from "@fungi.computer/caps/components/action-row";
import { Button } from "@fungi.computer/caps/components/button";
import { CopyField } from "@fungi.computer/caps/components/copy-field";
import { FormFooter } from "@fungi.computer/caps/components/field";
import {
  SchemaForm,
  field,
  useSchemaForm,
  useSchemaFormStatus,
} from "@fungi.computer/caps/form";
import { addressKey } from "@fungi.computer/nacre/app-directory";
import { appPermissionActions } from "@fungi.computer/nacre/app-permissions/settings-actions";
import type { WorkbenchDirectory } from "@fungi.computer/nacre/workbench-directory";
import { Sigil } from "@fungi.computer/sigils";
import { SettingsGroup } from "@fungi.computer/tourtois/settings-item";
import { useSettingsLeaveGuard } from "@fungi.computer/tourtois/settings-leave-guard";
import type {
  Accepted,
  Navigate,
} from "@fungi.computer/tourtois/settings-sections";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useRef, type ComponentProps } from "react";
import * as z from "zod";
import { defaultsActions } from "@fungi.computer/agar/settings/defaults";
import { useSettings } from "../../settings.js";
import { BazaarOffer } from "../selling/bazaar-offer.js";
import { sellableAppsQuery } from "../selling/queries.js";
import { HostLink } from "../shared/host-link.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { useReplayKey } from "../shared/replay-key.js";
import { useQuestion } from "../shared/use-question.js";
import { appsQuery, copiesQuery, useForkableApps } from "./queries.js";
import { RemoveApp } from "./removed-apps.js";

type App = WorkbenchDirectory["apps"][number];

/** Why an App that has a job nobody else does now stays; the host refuses it too. */
function neededAs(
  { surfaceId }: App,
  roles: WorkbenchDirectory["roles"],
  choosesDefaults: boolean,
): string | null {
  if (roles.shell?.surfaceId === surfaceId)
    return "This App is your desktop. Choose another desktop first.";
  if (roles.settings?.surfaceId !== surfaceId) return null;
  return choosesDefaults
    ? "This App shows your settings. Choose another App for Settings under Default Apps first."
    : "This App shows your settings, so it can't be removed.";
}
const nameOf = (app: App) => app.displayName ?? app.appId;

/** Every App's editor stays mounted, so what is typed survives moving between Apps. */
export function AppAdvanced({
  selectedKey,
  visible,
  toFork = false,
  onNavigate,
  onAccepted,
}: Readonly<{
  selectedKey: string | null;
  visible: boolean;
  toFork?: boolean;
  onNavigate: Navigate;
  onAccepted: Accepted;
}>) {
  const settings = useSettings();
  const { data } = useQuery(appsQuery(settings));
  const forkableRead = useForkableApps(true);
  const forkable = forkableRead.data?.appIds;
  return data?.apps.map((app) => {
    const key = addressKey(app.address);
    const shown = visible && key === selectedKey;
    return (
      <div key={key} className="tourtois-settings-advanced" hidden={!shown}>
        {shown && settings.offers(sellingActions.apps) ? (
          <SellLink
            appId={app.appId}
            onSelect={() => {
              onNavigate({ category: "selling", appId: app.appId });
            }}
          />
        ) : null}
        {shown && settings.offers(sellingActions.offer) ? (
          <BazaarOffer appId={app.appId} />
        ) : null}
        {shown && toFork && forkable === undefined ? (
          <ForkableState query={forkableRead} />
        ) : null}
        {forkable?.includes(app.appId) === true ? (
          <TeamCopy
            app={app}
            appKey={key}
            reveal={shown && toFork}
            onNavigate={onNavigate}
            onAccepted={onAccepted}
          />
        ) : null}
        {settings.offers(appPermissionActions.resetVersion) ? (
          <Version app={app} appKey={key} onAccepted={onAccepted} />
        ) : null}
        {settings.offers(appPermissionActions.remove) ? (
          <RemoveApp
            appKey={key}
            name={nameOf(app)}
            needed={neededAs(
              app,
              data.roles,
              settings.offers(defaultsActions.list),
            )}
            onAccepted={onAccepted}
          />
        ) : null}
      </div>
    );
  });
}

function SellLink({
  appId,
  onSelect,
}: Readonly<{ appId: string; onSelect: () => void }>) {
  const { data } = useQuery(sellableAppsQuery(useSettings()));
  if (data?.apps.some((app) => app.appId === appId) !== true) return null;
  return (
    <ActionRow
      label="Sell on the Bazaar"
      description="Open Selling"
      icon={<Sigil name="sell" />}
      onClick={onSelect}
    />
  );
}

type Row = Readonly<{ app: App; appKey: string; onAccepted: Accepted }>;

/**
 * The host said no, so nothing was made and asking again asks anew. After
 * anything else the copy may exist. A host without a publisher can't make one
 * however often it is asked.
 */
const saidNo = (cause: unknown) =>
  cause instanceof SettingsRefusal &&
  (cause.code === "publisher_missing" ||
    (cause.status < 500 && cause.status !== 408 && cause.status !== 429));

/** Whether the host has said which Apps can be copied, and why not if not. */
export function ForkableState({
  query,
}: Readonly<{ query: ComponentProps<typeof LoadState>["query"] }>) {
  return <LoadState name="The Apps you can copy" query={query} />;
}

/** Copy the App into the Team. A lost answer repeats the same copy. */
function TeamCopy({
  app,
  appKey,
  reveal,
  onNavigate,
  onAccepted,
}: Row & Readonly<{ reveal: boolean; onNavigate: Navigate }>) {
  const settings = useSettings();
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reveal) group.current?.scrollIntoView({ block: "nearest" });
  }, [reveal]);
  const name = nameOf(app);
  const cache = useQueryClient();
  const copies = useQuery({
    ...copiesQuery(settings),
    enabled: settings.offers(appPermissionActions.copies),
  });
  const made =
    copies.data?.copies.filter((copy) => copy.platformAppId === app.appId) ??
    [];
  const replay = useReplayKey<{ appKey: string }>();
  const fork = useMutation({
    mutationFn: async () => {
      const { requestId, ...input } = replay.begin({ appKey });
      return settings.run(appPermissionActions.fork, input, { requestId });
    },
    onSuccess: async () => {
      replay.clear();
      notice.done(`${name} copied to your Team.`);
      await cache.invalidateQueries({
        queryKey: copiesQuery(settings).queryKey,
      });
      await onAccepted();
    },
    onError: (cause) => {
      if (saidNo(cause)) replay.clear();
      notice.failed(`${name} wasn't copied`, cause);
    },
  });
  const retryLabel = "Try the copy again";
  const copyLabel =
    replay.current !== null && !fork.isPending
      ? retryLabel
      : made.length > 0
        ? "Make another copy"
        : "Make my own copy";
  return (
    <div ref={group}>
      <SettingsGroup title="Team copy" padded>
        <p className="tourtois-settings-description">
          Make a copy of {name} that your Team owns, with its own source
          repository.{" "}
          {settings.offers(appPermissionActions.copies)
            ? "Edit it in Team Git, then build and publish it in App releases."
            : "Ask an Agent to change it."}
        </p>
        {!settings.offers(appPermissionActions.copies) && fork.data ? (
          <CopyField fieldLabel="Repository" value={fork.data.repository} />
        ) : null}
        {settings.offers(appPermissionActions.copies) ? (
          <LoadState name={`Your copies of ${name}`} query={copies} />
        ) : null}
        {made.map((copy) => (
          <Fragment key={copy.appId}>
            <CopyField fieldLabel="Repository" value={copy.repository} />
            <HostLink
              href={copy.releasesUrl}
              label={`Build and publish your ${name}`}
              text="Open App releases ↗"
            />
          </Fragment>
        ))}
        {made.length === 0 ? null : (
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              onNavigate({
                category: "connectors",
                target: { kind: "connector", connectorId: "team-git" },
              });
            }}
          >
            Open Team Git access
          </Button>
        )}
        <Button
          size="xs"
          variant="outline"
          aria-label={
            copyLabel === retryLabel ? undefined : `${copyLabel} of ${name}`
          }
          loading={fork.isPending}
          disabled={fork.isPending}
          onClick={() => {
            fork.mutate();
          }}
        >
          {copyLabel}
        </Button>
      </SettingsGroup>
    </div>
  );
}

const versionSchema = z.object({
  appId: z
    .string()
    .trim()
    .min(1, "Enter the registered App ID for this version.")
    .max(256)
    .meta(field({ label: "App ID" })),
  releaseId: z
    .string()
    .trim()
    .min(1, "Enter a Release ID to select a version.")
    .max(256)
    .meta(field({ label: "Release ID" })),
  surfaceRoute: z
    .string()
    .trim()
    .max(256)
    .meta(
      field({ label: "Route", optional: true, placeholder: "Optional route" }),
    ),
});

/** Which version the Team runs. The host asks before it changes. */
function Version({ app, appKey, onAccepted }: Row) {
  const settings = useSettings();
  const failedWords = `The version of ${nameOf(app)} wasn't changed`;
  const reset = useQuestion(appPermissionActions.resetVersion, {
    done: `${nameOf(app)} runs its default version.`,
    failed: failedWords,
    onDone: onAccepted,
  });
  const choose = useQuestion(appPermissionActions.chooseVersion, {
    failed: failedWords,
    onDone: onAccepted,
  });
  const model = useSchemaForm({
    schema: versionSchema,
    defaultValues: {
      appId: app.override?.appId ?? app.appId,
      releaseId: app.override?.releaseId ?? app.releaseId ?? "",
      surfaceRoute: app.override?.surfaceRoute ?? "",
    },
    onSubmit: async ({ appId, releaseId, surfaceRoute }) => {
      const asked = {
        appKey,
        releaseId,
        source: { appId, surfaceRoute: surfaceRoute || null },
      };
      const checked = appPermissionActions.chooseVersion.input.safeParse(asked);
      if (!checked.success)
        return {
          kind: "refused",
          fields: Object.fromEntries(
            checked.error.issues.map(({ path, message }) => [
              String(path.at(-1)),
              message,
            ]),
          ),
        };
      try {
        const { outcome } = await choose.mutateAsync(asked);
        return outcome === "done" ? undefined : { kind: "refused" };
      } catch {
        // Its toast has said why; the form keeps what was typed.
        return { kind: "refused" };
      }
    },
  });
  const { dirty, submitting } = useSchemaFormStatus(model);
  const busy = submitting || reset.isPending;
  useSettingsLeaveGuard(() => (busy ? "pending" : dirty ? "dirty" : "clean"));
  const revoking =
    app.enforcement?.state === "pending" ? app.enforcement.outstanding : null;
  const useDefault = (
    <Button
      size="xs"
      variant="outline"
      disabled={busy}
      onClick={() => {
        reset.mutate(
          { appKey },
          {
            onSuccess: ({ outcome }) => {
              if (outcome === "done") model.discard();
            },
          },
        );
      }}
    >
      Use platform default
    </Button>
  );
  return (
    <SettingsGroup title="Version" padded>
      <dl className="tourtois-app-settings-facts">
        <div>
          <dt>Runs now</dt>
          <dd>{app.releaseId ?? "Unavailable"}</dd>
        </div>
        <div>
          <dt>Chosen by</dt>
          <dd>{app.override == null ? "Platform default" : "Your Team"}</dd>
        </div>
      </dl>
      {revoking === null ? null : (
        <p className="tourtois-app-settings-enforcement" role="status">
          {`${String(revoking)} permission${revoking === 1 ? " is" : "s are"} still being switched off.`}
        </p>
      )}
      {settings.offers(appPermissionActions.chooseVersion) ? (
        <SchemaForm
          model={model}
          aria-label="Version"
          disabled={busy}
          footer={
            <FormFooter divider={false} error={model.error}>
              {useDefault}
              <Button type="submit" size="xs" loading={submitting}>
                Select version
              </Button>
            </FormFooter>
          }
        />
      ) : (
        useDefault
      )}
    </SettingsGroup>
  );
}
