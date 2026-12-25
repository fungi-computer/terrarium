import { failureMessage } from "@fungi.computer/agar/errors";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@fungi.computer/caps/components/button";
import { FormFooter } from "@fungi.computer/caps/components/field";
import {
  SchemaForm,
  field,
  sections,
  useSchemaForm,
} from "@fungi.computer/caps/form";
import { requestIds } from "@fungi.computer/tourtois/team-directory";
import * as z from "zod";
import { useSettings } from "../../settings.js";
import { channelsActions } from "@fungi.computer/agar/settings/channels";
import { agentsKey } from "./keys.js";

const schema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(256)
      .meta(
        field({
          label: "Assistant name",
          help: "Visitors see this name. For example, Fern shop helper.",
          placeholder: "Fern shop helper",
          required: true,
          section: "assistant",
        }),
      ),
  })
  .meta(
    sections({
      assistant: {
        title: "1. Name your assistant",
        description:
          "Create an Agent for your website. Next, add your website address and the facts it should use.",
      },
    }),
  );

/** Uses the ordinary Agent creation door; a website assistant needs no Computer. */
export function WebsiteAssistant({
  onCreated,
  onCancel,
}: {
  onCreated: () => void;
  onCancel: () => void;
}) {
  const settings = useSettings();
  const cache = useQueryClient();
  const create = useMutation({
    mutationFn: ({ name, requestId }: { name: string; requestId: string }) =>
      settings.run(channelsActions.createAssistant, { name }, { requestId }),
    onSuccess: async () => {
      onCreated();
      await cache.invalidateQueries({ queryKey: agentsKey });
    },
  });
  const model = useSchemaForm({
    schema,
    defaultValues: { name: "" },
    onSubmit: async (value) => {
      try {
        await create.mutateAsync({
          name: value.name,
          requestId: requestIds.request.generate(),
        });
        return { kind: "saved" };
      } catch (cause) {
        return {
          kind: "refused",
          error:
            cause instanceof Error
              ? cause.message
              : failureMessage("The assistant could not be created", cause),
        };
      }
    },
  });
  return (
    <SchemaForm
      model={model}
      aria-label="Create a website assistant"
      disabled={create.isPending}
      footer={
        <FormFooter error={create.error?.message ?? model.error}>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          {create.isError ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                create.mutate(create.variables);
              }}
            >
              Retry saved request
            </Button>
          ) : null}
          <Button
            type="submit"
            loading={create.isPending}
            loadingLabel="Creating assistant…"
          >
            Continue
          </Button>
        </FormFooter>
      }
    />
  );
}
