import { vaultActions } from "@fungi.computer/agar/settings/vault";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList, FactRow } from "@fungi.computer/caps/components/data-list";
import { FormFooter } from "@fungi.computer/caps/components/field";
import { Select } from "@fungi.computer/caps/components/select";
import {
  FormField,
  FormFields,
  SchemaForm,
  field,
  useSchemaForm,
} from "@fungi.computer/caps/form";
import {
  SettingsEmpty,
  SettingsGroup,
} from "@fungi.computer/tourtois/settings-item";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import * as z from "zod";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import {
  agentModelsQuery,
  type AgentModels as Models,
  type Vault,
} from "./queries.js";

type Choice = z.output<typeof vaultActions.chooseAgentModel.input>;

const hostDefault = "default";

/** What one Agent runs on now, in a few words. */
function runsOn(
  { models, catalogs }: Models,
  keys: Vault["modelKeys"],
  { choice }: Models["agents"][number],
): string {
  const key = keys.find(({ keyId }) => keyId === choice?.keyId);
  if (models === "missing" && choice?.keySource !== "byok")
    return "Not connected";
  if (choice === null) return "Unavailable";
  if (choice.keySource === "byok" && key === undefined) return "Not connected";
  const { providerId, modelId } = choice.model;
  const catalog = catalogs[providerId];
  const name =
    catalog === undefined
      ? modelId
      : (catalog.find(({ id }) => id === modelId)?.name ??
        "Model unavailable for tools");
  const replaced =
    choice.retirement === undefined
      ? null
      : choice.retirement.reason === "retired"
        ? "replaces a model its provider retired"
        : "replaces a model that is no longer available";
  return [name, key?.label, replaced]
    .filter((part) => part !== undefined && part !== null)
    .join(" · ");
}

/** The model each Agent chats on, for a host that keeps one per Agent. */
export function AgentModels({ vault }: { vault: Vault }) {
  const settings = useSettings();
  const client = useQueryClient();
  const query = agentModelsQuery(settings);
  const models = useQuery(query);
  const choose = useMutation({
    mutationFn: (choice: Choice) =>
      settings.run(vaultActions.chooseAgentModel, choice),
    onSuccess: () => {
      notice.done("The Agent's model was saved.");
    },
    onError: (cause) => {
      notice.failed("The model could not be saved", cause);
    },
    onSettled: () => client.invalidateQueries({ queryKey: query.queryKey }),
  });
  const { data } = models;
  return (
    <SettingsGroup
      title="Agent models"
      note="The model each Agent chats on, and the key it runs on."
    >
      {data === undefined ? (
        <LoadState name="Agent models" query={models} />
      ) : (
        <>
          {data.models === "missing" ? (
            <p role="status" className="tourtois-settings-note">
              No model is connected yet. The default cannot reply until you add
              a model key.
            </p>
          ) : null}
          <DataList density="compact" aria-label="Agent models">
            {data.agents.length === 0 ? (
              <SettingsEmpty>Create an Agent first.</SettingsEmpty>
            ) : null}
            {data.agents.map((agent) => (
              <FactRow key={agent.agentId} label={agent.name}>
                {runsOn(data, vault.modelKeys, agent)}
              </FactRow>
            ))}
          </DataList>
          {data.agents.length > 0 ? (
            <ChooseModel
              key={vault.modelKeys.map(({ keyId }) => keyId).join(":")}
              models={data}
              vault={vault}
              saving={choose.isPending}
              onChoose={async (choice) => {
                await choose.mutateAsync(choice);
              }}
            />
          ) : null}
        </>
      )}
    </SettingsGroup>
  );
}

function ChooseModel({
  models: { models, agents, catalogs },
  vault: { modelKeys: keys, providers },
  saving,
  onChoose,
}: {
  models: Models;
  vault: Vault;
  saving: boolean;
  onChoose: (choice: Choice) => Promise<void>;
}) {
  const schema = useMemo(
    () =>
      z.object({
        agentId: z.string().meta(
          field({
            label: "Agent",
            kind: "select",
            options: Object.fromEntries(
              agents.map(({ agentId, name }) => [agentId, name]),
            ),
          }),
        ),
        source: z.string(),
        modelId: z.string(),
      }),
    [agents],
  );
  const model = useSchemaForm({
    schema,
    defaultValues: {
      agentId: agents[0]?.agentId ?? "",
      source: keys[0]?.keyId ?? hostDefault,
      modelId: "",
    },
    onSubmit: async ({ agentId, source, modelId: picked }) => {
      const key = keys.find(({ keyId }) => keyId === source);
      if (source !== hostDefault && key === undefined)
        return { kind: "refused", fields: { source: "Choose a stored key." } };
      const available = key === undefined ? [] : (catalogs[key.provider] ?? []);
      const modelId = picked || available.find(({ tools }) => tools)?.id;
      if (key !== undefined && !available.some(({ id }) => id === modelId))
        return {
          kind: "refused",
          fields: { modelId: "Choose a supported model for this key." },
        };
      try {
        await onChoose({
          agentId,
          model:
            key === undefined
              ? null
              : {
                  keyId: key.keyId,
                  provider: key.provider,
                  modelId: modelId ?? "",
                },
        });
        return { kind: "saved" };
      } catch {
        // The change above already said what went wrong.
        return { kind: "refused" };
      }
    },
  });
  const defaultText =
    models === "missing" ? "Default model (not connected)" : "Default model";
  return (
    <SchemaForm
      model={model}
      layout="columns"
      aria-label="Choose Agent model"
      disabled={saving}
      footer={
        <FormFooter divider={false}>
          <Button type="submit" size="xs" disabled={saving}>
            {saving ? "Saving…" : "Save model"}
          </Button>
        </FormFooter>
      }
    >
      <FormFields model={model} names={["agentId"]} />
      <FormField form={model.form} name="source" label="Runs on">
        {(source) => (
          <Select
            name="source"
            value={source.state.value}
            onChange={(event) => {
              source.handleChange(event.target.value);
              model.form.setFieldValue("modelId", "");
            }}
          >
            <option value={hostDefault}>{defaultText}</option>
            {keys.map(({ keyId, label, provider }) => (
              <option key={keyId} value={keyId}>
                {`${label} (${providers.find(({ id }) => id === provider)?.label ?? provider})`}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <model.form.Subscribe selector={(state) => state.values.source}>
        {(source) => {
          const key = keys.find(({ keyId }) => keyId === source);
          if (key === undefined) return null;
          const available = catalogs[key.provider] ?? [];
          const first = available.find(({ tools }) => tools)?.id;
          return (
            <FormField
              form={model.form}
              name="modelId"
              label="Model"
              description="Choose tools for work in Apps. Other models may not use tools. Newest releases first in each group. Prices show input and output in USD per million tokens."
            >
              {(choice) => (
                <Select
                  name="modelId"
                  value={choice.state.value || (first ?? "")}
                  onChange={(event) => {
                    choice.handleChange(event.target.value);
                  }}
                >
                  {first === undefined ? (
                    <option value="">
                      {available.length === 0
                        ? "No supported models available"
                        : "Choose a model"}
                    </option>
                  ) : null}
                  <ModelGroup
                    label="Tools"
                    note="tools"
                    models={available.filter(({ tools }) => tools)}
                  />
                  <ModelGroup
                    label="Other models (may not use tools)"
                    note="chat only"
                    models={available.filter(({ tools }) => !tools)}
                  />
                </Select>
              )}
            </FormField>
          );
        }}
      </model.form.Subscribe>
    </SchemaForm>
  );
}

function ModelGroup({
  label,
  note,
  models,
}: {
  label: string;
  note: string;
  models: Models["catalogs"][string];
}) {
  return models.length === 0 ? null : (
    <optgroup label={label}>
      {models.map(({ id, name, input, output }) => (
        <option key={id} value={id}>
          {`${name} · ${note} · $${String(input)} / $${String(output)}`}
        </option>
      ))}
    </optgroup>
  );
}
