import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { vaultActions } from "@fungi.computer/agar/settings/vault";
import { Badge } from "@fungi.computer/caps/components/badge";
import { Button } from "@fungi.computer/caps/components/button";
import { FormFooter } from "@fungi.computer/caps/components/field";
import {
  SchemaForm,
  FormFields,
  useSchemaForm,
  useSchemaFormStatus,
  field,
  type SubmitResult,
} from "@fungi.computer/caps/form";
import { SettingsGroup } from "@fungi.computer/tourtois/settings-item";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as z from "zod";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { failed } from "../shared/notice.js";
import { teamDefaultQuery, type Vault } from "./queries.js";

type Setting = z.output<typeof vaultActions.chooseTeamDefault.input>;

function modelSourceFields(help: string, placeholder: string) {
  return z.strictObject({
    keySource: z.enum(["platform", "byok"]),
    model: z
      .string()
      .trim()
      .meta(
        field({
          label: "Default model on your own key",
          help,
          placeholder,
        }),
      ),
  });
}
type ModelSourceValues = z.input<ReturnType<typeof modelSourceFields>>;

/** Which models the Team's Agents run on when they don't pick one. */
export function TeamDefault({ keys }: { keys: Vault["modelKeys"] }) {
  const settings = useSettings();
  const client = useQueryClient();
  const query = teamDefaultQuery(settings);
  const source = useQuery(query);
  const current = source.data?.current ?? null;
  const choose = useMutation({
    mutationFn: (setting: Setting) =>
      settings.run(vaultActions.chooseTeamDefault, setting),
    onMutate: async (setting) => {
      await client.cancelQueries({ queryKey: query.queryKey });
      const previous = client.getQueryData(query.queryKey);
      client.setQueryData(query.queryKey, { current: setting });
      return previous;
    },
    onError: (_error, _setting, previous) => {
      client.setQueryData(query.queryKey, previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: query.queryKey }),
  });

  const byok = current?.keySource === "byok";
  const modelDescription =
    keys.length === 0
      ? "Add a provider key above, then choose “Use our own keys.” Format the default as @byok/<provider>/<model>."
      : "Used when an Agent doesn't pick one. Format: @byok/<provider>/<model>, e.g. @byok/anthropic/claude-sonnet-5-5.";
  const fields = modelSourceFields(
    modelDescription,
    current?.model ??
      (keys[0] === undefined
        ? "@byok/<provider>/<model>"
        : `@byok/${keys[0].provider}/…`),
  );
  const save = async (
    value: z.output<typeof fields>,
  ): Promise<SubmitResult<ModelSourceValues>> => {
    if (value.keySource === "byok" && keys.length === 0)
      return {
        kind: "refused",
        error: "Add a provider key above, then choose “Use our own keys.”",
      };
    const setting = {
      keySource: value.keySource,
      model: value.keySource === "byok" ? value.model || null : null,
    };
    try {
      await choose.mutateAsync(setting);
      return { kind: "saved", values: value };
    } catch (cause) {
      if (cause instanceof SettingsRefusal && cause.status === 400)
        return {
          kind: "refused",
          fields: {
            model: "Use @byok/<provider>/<model> for the default model.",
          },
        };
      return {
        kind: "refused",
        error: failed("Couldn't change the default", cause),
      };
    }
  };
  const model = useSchemaForm({
    schema: fields,
    defaultValues: {
      keySource: current?.keySource ?? "platform",
      model: current?.model ?? "",
    },
    onSubmit: save,
  });
  const { submitting } = useSchemaFormStatus(model);
  const disabled = !source.isSuccess || submitting;
  const applySource = (keySource: ModelSourceValues["keySource"]) => {
    if (!source.isSuccess || model.form.state.isSubmitting) return;
    model.form.setFieldValue("keySource", keySource);
    void model.submit();
  };
  return (
    <SettingsGroup
      title="Team default for Agents"
      padded
      aside={
        <Badge size="sm" tone="neutral" variant="quiet">
          {byok ? "Your own keys" : "Fungi models"}
        </Badge>
      }
      note="Fungi models are billed to the Team with the markup shown on the Billing page. Runs on your own keys are billed by the provider; Fungi records the usage and charges $0."
    >
      {source.data === undefined ? (
        <LoadState name="The Team default" query={source} />
      ) : (
        <SchemaForm
          model={model}
          disabled={disabled}
          aria-label="Team model settings"
          footer={
            <FormFooter error={model.error}>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={disabled}
                onClick={() => {
                  applySource("platform");
                }}
              >
                Use Fungi models
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={disabled || keys.length === 0}
                onClick={() => {
                  applySource("byok");
                }}
              >
                Use our own keys
              </Button>
            </FormFooter>
          }
        >
          <FormFields model={model} names={["model"]} />
        </SchemaForm>
      )}
    </SettingsGroup>
  );
}
