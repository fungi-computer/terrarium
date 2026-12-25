import { connectionsActions } from "@fungi.computer/agar/settings/connections";
import { useState } from "react";
import { useSettings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import { trackerKey } from "./queries.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList, DataRow } from "@fungi.computer/caps/components/data-list";
import { Status } from "@fungi.computer/caps/components/status";
import {
  FormFields,
  SchemaForm,
  field,
  useSchemaForm,
  useSchemaFormStatus,
} from "@fungi.computer/caps/form";
import { Field } from "@fungi.computer/caps/components/field";
import { Sigil } from "@fungi.computer/sigils";
import { SettingsConfirm } from "@fungi.computer/tourtois/settings-confirm";
import { useSettingsLeaveGuard } from "@fungi.computer/tourtois/settings-leave-guard";

const consentSchema = z.object({
  consent: z.boolean().meta(
    field({
      label:
        "I authorize Fungi to create and access this Team’s tracker repository.",
      kind: "checkbox",
    }),
  ),
});
const trackerSchema = connectionsActions.tracker.output;
type Tracker = z.output<typeof trackerSchema>;
const statusText = {
  authorizing: "Enabling access",
  active: "Enabled",
  revoking: "Revocation pending",
  revoked: "Access revoked",
} as const;

/** Team-owner consent. Hub admits the owner and returns only grant metadata. */
export function TrackerRepository({ isOwner }: { isOwner: boolean }) {
  const settings = useSettings();
  const client = useQueryClient();
  const current = useQuery({
    queryKey: trackerKey,
    queryFn: ({ signal }) =>
      settings.run(connectionsActions.tracker, {}, { signal }),
    retry: false,
    refetchOnWindowFocus: true,
    // Every cache write (including a late focus/reconnect read) preserves the
    // newest revision. A grant persists after revocation; null cannot erase it.
    structuralSharing: (previous, incoming) => {
      const next = trackerSchema.parse(incoming);
      const prior = trackerSchema.safeParse(previous);
      const known = prior.success ? prior.data.grant : null;
      return known !== null &&
        (next.grant === null || known.revision > next.grant.revision)
        ? previous
        : next;
    },
  });
  const change = useMutation({
    mutationFn: (enabled: boolean) =>
      settings.run(connectionsActions.changeTracker, { enabled }),
    onMutate: async () => {
      await client.cancelQueries({ queryKey: trackerKey });
    },
    onSuccess: (tracker) => {
      client.setQueryData<Tracker>(trackerKey, tracker);
      model.discard();
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: trackerKey });
    },
  });
  const model = useSchemaForm({
    schema: consentSchema,
    defaultValues: { consent: false },
    onSubmit: async ({ consent }) => {
      if (!consent) return { kind: "refused" };
      try {
        await change.mutateAsync(true);
        return { kind: "saved", values: { consent: false } };
      } catch {
        // The existing query/mutation projection owns failure and lost-reply reconciliation.
        return { kind: "refused" };
      }
    },
  });
  const { dirty, submitting, canSubmit } = useSchemaFormStatus(model);
  useSettingsLeaveGuard(() =>
    change.isPending || submitting ? "pending" : "clean",
  );
  const [revoking, setRevoking] = useState(false);
  const grant = current.data?.grant;
  const waiting = grant?.state === "authorizing" || grant?.state === "revoking";
  // A lost mutation reply is reconciled by a read confirming its outcome.
  const confirmed =
    grant?.state === (change.variables === true ? "active" : "revoked");
  const unavailable = current.isError || (change.isError && !confirmed);
  return (
    <section
      aria-label="Issue tracker repository"
      className="tourtois-tracker-repository"
    >
      <DataList density="compact" aria-label="Tracker repository">
        <DataRow>
          <Field
            orientation="horizontal"
            readout
            icon={<Sigil name="read" />}
            label="Issue tracker repository"
            description="Allow Fungi to create a Git repository for this Team’s issue tracker and manage its access."
          >
            <Status
              role="status"
              size="compact"
              tone={grant?.state === "active" ? "success" : "neutral"}
              motion={current.isPending || waiting ? "pulse" : "none"}
              label={
                current.isPending
                  ? "Loading Git settings…"
                  : grant
                    ? statusText[grant.state]
                    : current.isError
                      ? "Status unavailable"
                      : "Not enabled"
              }
            />
          </Field>
        </DataRow>
        {grant ? (
          <>
            <DataRow className="tourtois-tracker-repository-row">
              <span>Repository</span>
              <code className="tourtois-tracker-repository-value">
                {grant.repository}
              </code>
            </DataRow>
            <DataRow className="tourtois-tracker-repository-row">
              <span>Branch</span>
              <code className="tourtois-tracker-repository-value">
                {grant.branch}
              </code>
            </DataRow>
          </>
        ) : null}
      </DataList>
      {!isOwner ? (
        <p className="tourtois-tracker-repository-note">
          Only the Team owner can enable or revoke access.
        </p>
      ) : null}
      {unavailable ? (
        <p
          role="alert"
          className="tourtois-tracker-repository-note"
          data-tone="error"
        >
          {failed(
            "Git settings could not be updated or loaded",
            current.error ?? change.error,
          )}{" "}
          We’ll check again when you return to this window.
        </p>
      ) : null}
      {waiting ? (
        <p className="tourtois-tracker-repository-note">
          The request has not finished. We’ll check again when you return to
          this window. If it stays pending, contact support.
        </p>
      ) : null}
      {isOwner &&
      !current.isPending &&
      !current.isError &&
      (!grant || grant.state === "revoked") ? (
        <SchemaForm
          model={model}
          aria-label="Tracker repository consent"
          footer={null}
        >
          <div className="tourtois-tracker-repository-action">
            <FormFields
              model={model}
              names={["consent"]}
              disabled={change.isPending}
            />
            <Button
              type="submit"
              size="sm"
              disabled={!dirty || !canSubmit || submitting || change.isPending}
            >
              Enable
            </Button>
          </div>
        </SchemaForm>
      ) : null}
      {grant?.state === "active" ||
      (isOwner && grant && grant.state !== "revoked") ? (
        <div className="tourtois-tracker-repository-action">
          {grant.state === "active" ? (
            <p className="tourtois-tracker-repository-note">
              Revoking access preserves the repository’s history.
            </p>
          ) : null}
          {isOwner ? (
            <Button
              size="sm"
              variant="outline"
              disabled={change.isPending}
              onClick={() => {
                setRevoking(true);
              }}
            >
              Revoke access
            </Button>
          ) : null}
          <SettingsConfirm
            open={revoking}
            title="Revoke access to the issue tracker repository?"
            description="Fungi stops reading and writing the Team's issues there. The repository keeps its history, and you can enable access again."
            confirmLabel="Revoke repository access"
            busy={change.isPending}
            onClose={() => {
              setRevoking(false);
            }}
            onConfirm={() => {
              change.mutate(false);
            }}
          />
        </div>
      ) : null}
    </section>
  );
}
