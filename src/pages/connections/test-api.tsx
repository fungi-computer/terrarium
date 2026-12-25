import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { connectionsActions } from "@fungi.computer/agar/settings/connections";
import { useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import * as z from "zod";
import { useSettings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import { apiQuery } from "./queries.js";
import { FieldSet } from "@fungi.computer/caps/components/field";
import {
  FormFields,
  SchemaForm,
  field,
  useSchemaForm,
} from "@fungi.computer/caps/form";
import { Textarea } from "@fungi.computer/caps/components/textarea";
import { Button } from "@fungi.computer/caps/components/button";
import { Status } from "@fungi.computer/caps/components/status";
import { Display } from "@fungi.computer/caps/components/surface";
import { Alert } from "@fungi.computer/caps/components/alert";

const jsonText = z.string().transform((text, context) => {
  try {
    return z.json().parse(JSON.parse(text));
  } catch {
    context.addIssue({
      code: "custom",
      message: "Enter valid JSON arguments.",
    });
    return z.NEVER;
  }
});
const jsonArguments = jsonText.meta(
  field<string>({
    label: "JSON arguments",
    render: (control) => (
      <Textarea
        id={control.id}
        name={control.name}
        aria-describedby={control["aria-describedby"]}
        aria-invalid={control["aria-invalid"]}
        disabled={control.disabled}
        onBlur={control.onBlur}
        value={control.value}
        onChange={(event) => {
          control.onChange(event.currentTarget.value);
        }}
      />
    ),
  }),
);

/** A member tests only the saved selection/version; the host owns egress and auth. */
export function ConnectorTest({
  connectorId,
  isOwner,
}: {
  connectorId: string;
  isOwner: boolean;
}) {
  const settings = useSettings();
  const saved = useQuery(apiQuery(settings, connectorId));
  const schema = useMemo(
    () =>
      z.object({
        operation: z
          .string()
          .refine(
            (name) => saved.data?.operations.some((item) => item.name === name),
            "Choose a saved operation.",
          )
          .meta(
            field({
              label: "Saved operation",
              kind: "select",
              options: Object.fromEntries(
                (saved.data?.operations ?? []).map((item) => [
                  item.name,
                  `${item.method} ${item.path} · ${item.effect === "write" ? "Write" : "Read"}`,
                ]),
              ),
            }),
          ),
        input: jsonArguments,
      }),
    [saved.data],
  );
  const test = useMutation({
    mutationFn: (value: z.output<typeof schema>) => {
      const selected = saved.data?.operations.find(
        (item) => item.name === value.operation,
      );
      if (!saved.data || !selected)
        throw new Error("Choose a saved operation.");
      return settings.run(connectionsActions.testApi, {
        connectorId,
        expectedVersion: saved.data.version,
        operation: { method: selected.method, path: selected.path },
        input: value.input,
      });
    },
  });
  const model = useSchemaForm({
    schema,
    defaultValues: {
      operation: saved.data?.operations[0]?.name ?? "",
      input: "{}",
    },
    onSubmit: async (value) => {
      try {
        await test.mutateAsync(value);
        return { kind: "saved" };
      } catch (cause) {
        // This closed host reason carries fixed owner copy, never a provider body.
        if (
          cause instanceof SettingsRefusal &&
          cause.code === "outcome_unknown"
        )
          return { kind: "refused", error: cause.message };
        if (cause instanceof SettingsRefusal && cause.status === 400)
          return {
            kind: "refused",
            fields: {
              input:
                "The operation refused these arguments. Check the JSON arguments and try again.",
            },
          };
        return {
          kind: "refused",
          error:
            cause instanceof SettingsRefusal && cause.status === 409
              ? "Changed elsewhere. Reload the Connector before testing again."
              : cause instanceof SettingsRefusal
                ? "The test call was refused. Check the operation, credentials and environment before trying again."
                : failed("The test call could not be completed", cause),
        };
      }
    },
  });
  return (
    <FieldSet legend="Test" disabled={!isOwner || test.isPending}>
      {saved.isPending ? <p>Loading saved operations…</p> : null}
      {saved.isError ? (
        <>
          <Alert tone="warning">
            {failed("The saved operations could not be loaded", saved.error)}
          </Alert>
          <Button
            onClick={() => {
              void saved.refetch();
            }}
          >
            Retry operations
          </Button>
        </>
      ) : null}
      {saved.data ? (
        <>
          <p>
            Calls use the saved Connector and its credentials. Write operations
            change data.
          </p>
          <SchemaForm
            model={model}
            aria-label="Test OpenAPI operation"
            disabled={!isOwner || test.isPending}
            onChange={() => {
              test.reset();
            }}
            footer={null}
          >
            <div className="flex flex-col gap-sm">
              <FormFields model={model} disabled={!isOwner || test.isPending} />
              <Button
                type="submit"
                variant="secondary"
                loading={test.isPending}
                disabled={!saved.data.operations.length}
              >
                Run test call
              </Button>
              {!isOwner ? <p>Only a Team owner can run test calls.</p> : null}
              {test.isSuccess ? (
                <>
                  <Status
                    tone="success"
                    glyph="check"
                    label="Test call succeeded"
                  />
                  <Display density="compact">
                    <pre>{test.data.result}</pre>
                  </Display>
                </>
              ) : null}
              {model.error ? <Alert tone="warning">{model.error}</Alert> : null}
            </div>
          </SchemaForm>
        </>
      ) : null}
    </FieldSet>
  );
}
