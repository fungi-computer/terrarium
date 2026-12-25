import { failureMessage } from "@fungi.computer/agar/errors";
import { marketplaceCategories } from "@fungi.computer/agar/marketplace";
import { SettingsRefusal } from "@fungi.computer/agar/settings";
import {
  listingInputSchema,
  sellingActions,
} from "@fungi.computer/agar/settings/selling";
import { Button } from "@fungi.computer/caps/components/button";
import { CardDescription } from "@fungi.computer/caps/components/card";
import { FormFooter } from "@fungi.computer/caps/components/field";
import { Input } from "@fungi.computer/caps/components/input";
import {
  SchemaForm,
  field,
  useSchemaForm,
  useSchemaFormStatus,
} from "@fungi.computer/caps/form";
import { AppIcon } from "@fungi.computer/tourtois/app-icon";
import { SettingsPageHead } from "@fungi.computer/tourtois/settings-item";
import { useSettingsLeaveGuard } from "@fungi.computer/tourtois/settings-leave-guard";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import * as z from "zod";
import { useSettings } from "../../settings.js";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { BazaarOffer } from "./bazaar-offer.js";
import { MissingSteps, StepRow } from "./step-row.js";
import { LoadState } from "../shared/load-state.js";
import {
  sellableAppsQuery,
  dollars,
  sellerCountryNote,
  statusQuery,
  type SellableApp,
} from "./queries.js";

type Listing = z.output<typeof listingInputSchema>;

/** One App's listing: what is for sale now, or the form that puts it there. */
export function SellApp({
  appId,
  onSaved,
}: {
  appId: string;
  onSaved: () => void;
}) {
  const settings = useSettings();
  const apps = useQuery(sellableAppsQuery(settings));
  const status = useQuery(statusQuery(settings));
  if (apps.data === undefined || status.data === undefined)
    return (
      <section className="tourtois-settings-stack" aria-label="Sell an App">
        <LoadState
          name="Your App"
          query={apps.data === undefined ? apps : status}
        />
      </section>
    );
  const app = apps.data.apps.find((item) => item.appId === appId);
  const step = apps.data.steps.find((item) => item.appId === appId);
  const missing = (
    <MissingSteps
      unavailable={apps.data.unavailable}
      onRetry={() => void apps.refetch()}
    />
  );
  const next =
    step === undefined ? null : (
      <DataList density="compact" aria-label="What this App needs">
        <StepRow app={step} />
      </DataList>
    );
  if (!app)
    return (
      <section className="tourtois-settings-stack" aria-label="Sell an App">
        {missing}
        {next ??
          (apps.data.unavailable === undefined ? (
            <p className="tourtois-settings-empty">
              This App isn&apos;t one your Team can sell.
            </p>
          ) : null)}
      </section>
    );
  return (
    <>
      {missing}
      {next}
      <SellEditor
        app={app}
        paid={status.data.paid}
        platformFeeBasisPoints={status.data.platformFeeBasisPoints}
        verified={status.data.payouts === "verified"}
        onSaved={onSaved}
      />
    </>
  );
}

/**
 * Raw editor values use the same listing grammar; the submit receives a
 * complete draft. An App on offer whose newer version is not listed yet also
 * asks which version new buyers get.
 */
function listingFormSchema(
  app: SellableApp,
  paid: boolean,
  fee: number | null,
) {
  const listed = app.listing?.releaseId ?? app.releaseId;
  return z
    .strictObject({
      version: z.enum(["listed", "newest"]).meta(
        field({
          label: "Version for new buyers",
          kind: "select",
          options: {
            newest: "The newest version",
            listed: "The version listed now",
          },
          when: () => listed !== app.releaseId,
        }),
      ),
      name: listingInputSchema.shape.name.meta(field({ label: "Name" })),
      tagline: listingInputSchema.shape.tagline.meta(
        field({ label: "Tagline" }),
      ),
      description: listingInputSchema.shape.description.meta(
        field({ label: "Description", kind: "textarea", rows: 4 }),
      ),
      category: listingInputSchema.shape.category.meta(
        field({
          label: "Category",
          kind: "select",
          options: Object.fromEntries(
            marketplaceCategories.map((item) => [
              item,
              item.charAt(0).toUpperCase() + item.slice(1).replaceAll("-", " "),
            ]),
          ),
        }),
      ),
      icon: z.string().meta(
        field({
          label: "Icon",
          layout: "row",
          readOnly: true,
          icon: <AppIcon roles={app.roles} icon={app.icon} />,
          render: () => <span>App icon</span>,
        }),
      ),
      price: z.enum(["free", "one-time", "monthly"]).meta(
        field({
          label: "Price",
          kind: "select",
          options: {
            free: "Free",
            "one-time": { label: "One-time", disabled: !paid },
            monthly: { label: "Monthly", disabled: !paid },
          },
        }),
      ),
      amount: z.string().meta(
        field<string>({
          label: "Price in USD",
          kind: "money",
          currency: "USD",
          when: (values) => values.price !== "free",
          // Keep the existing numeric control and dynamic fee readout.
          render: (control) => {
            const amountMinor = Math.round(Number(control.value) * 100);
            const helpId = `${control.id}-fee`;
            return (
              <>
                <CardDescription id={helpId}>
                  {fee === null
                    ? "Minimum $0.50. Paid listings aren't available yet."
                    : `Minimum $0.50. You get ${dollars(amountMinor - Math.floor((amountMinor * fee) / 10_000))}; Fungi keeps ${String(fee / 100)}%.`}
                </CardDescription>
                <Input
                  id={control.id}
                  type="number"
                  min="0.50"
                  max="100000"
                  step="0.01"
                  aria-describedby={[control["aria-describedby"], helpId]
                    .filter(Boolean)
                    .join(" ")}
                  aria-invalid={control["aria-invalid"]}
                  disabled={control.disabled}
                  value={control.value}
                  onBlur={control.onBlur}
                  onChange={(event) => {
                    control.onChange(event.currentTarget.value);
                  }}
                />
              </>
            );
          },
        }),
      ),
    })
    .superRefine((values, context) => {
      if (values.price === "free") return;
      const price = listingInputSchema.shape.price.safeParse({
        kind: values.price,
        currency: "usd",
        amountMinor: Math.round(Number(values.amount) * 100),
      });
      if (!price.success)
        for (const issue of price.error.issues)
          context.addIssue({
            code: "custom",
            path: ["amount"],
            message: issue.message,
          });
    })
    .transform((values): z.input<typeof listingInputSchema> => ({
      appId: app.appId,
      releaseId: values.version === "newest" ? app.releaseId : listed,
      name: values.name,
      tagline: values.tagline,
      description: values.description,
      category: values.category,
      price:
        values.price === "free"
          ? { kind: "free" }
          : {
              kind: values.price,
              currency: "usd",
              amountMinor: Math.round(Number(values.amount) * 100),
            },
    }))
    .pipe(listingInputSchema);
}

function SellEditor({
  app,
  paid,
  platformFeeBasisPoints,
  verified,
  onSaved,
}: {
  app: SellableApp;
  paid: boolean;
  platformFeeBasisPoints: number | null;
  verified: boolean;
  onSaved: () => void;
}) {
  const settings = useSettings();
  const cache = useQueryClient();
  const [uncertain, setUncertain] = useState<Listing | null>(null);
  const save = useMutation({
    mutationFn: (listing: Listing) =>
      settings.run(
        app.listing ? sellingActions.change : sellingActions.list,
        listing,
      ),
    onSuccess: async () => {
      setUncertain(null);
      await cache.invalidateQueries({
        queryKey: sellableAppsQuery(settings).queryKey,
      });
      onSaved();
    },
    onError: async (error, listing) => {
      if (!(error instanceof SettingsRefusal) || error.status >= 500)
        setUncertain(listing);
      else setUncertain(null);
      if (error instanceof SettingsRefusal && error.status === 409)
        await Promise.all([
          cache.invalidateQueries({
            queryKey: sellableAppsQuery(settings).queryKey,
          }),
          cache.invalidateQueries({ queryKey: statusQuery(settings).queryKey }),
        ]);
    },
  });
  const schema = useMemo(
    () => listingFormSchema(app, paid, platformFeeBasisPoints),
    [app, paid, platformFeeBasisPoints],
  );
  const model = useSchemaForm<
    z.input<ReturnType<typeof listingFormSchema>>,
    z.output<ReturnType<typeof listingFormSchema>>
  >({
    schema,
    defaultValues: {
      version: "listed",
      name: app.listing?.name ?? app.name,
      tagline: app.listing?.tagline ?? "",
      description: app.listing?.description ?? "",
      category: app.listing?.category ?? "productivity",
      icon: app.icon ?? "",
      price: app.listing?.price.kind ?? "free",
      amount:
        app.listing && app.listing.price.kind !== "free"
          ? (app.listing.price.amountMinor / 100).toFixed(2)
          : "9.00",
    },
    onSubmit: async (draft) => {
      if (draft.price.kind !== "free" && !verified) {
        // Stripe opens beside this window, so the form keeps what is typed.
        const answer = await settings.ask(sellingActions.setUpPayouts, {});
        return {
          kind: "refused",
          ...((answer.outcome === "refused" ||
            answer.outcome === "unconfirmed") && {
            error: failureMessage(
              "Stripe could not be opened",
              new Error(answer.reason),
            ),
          }),
        };
      }
      try {
        await save.mutateAsync(uncertain ?? draft);
      } catch (error) {
        return {
          kind: "refused",
          error:
            !(error instanceof SettingsRefusal) || error.status >= 500
              ? "The listing status is uncertain. Retry the same request."
              : error.status === 403
                ? "Only a Team owner can sell Apps."
                : error.status === 409
                  ? error.code === "bazaar_seller_not_ready"
                    ? "Stripe setup isn’t finished. Continue setup to list this App."
                    : error.code === "app_changed"
                      ? error.message
                      : app.listing
                        ? "This App or its listing changed in the meantime. Look at it again, then save."
                        : "This Release is already listed. Refresh your Apps to see it."
                  : failureMessage("The listing could not be saved", error),
        };
      }
      return { kind: "saved" };
    },
  });
  const { dirty, submitting } = useSchemaFormStatus(model);
  useSettingsLeaveGuard(() =>
    submitting
      ? "pending"
      : uncertain
        ? "uncertain"
        : dirty
          ? "dirty"
          : "clean",
  );
  return (
    <section
      className="tourtois-settings-stack"
      aria-label={`Sell ${app.name}`}
    >
      <SettingsPageHead title={`Sell ${app.name}`} intro={app.stableRoute} />
      {app.listing ? <BazaarOffer appId={app.appId} /> : null}
      {!app.online ? (
        <p className="tourtois-settings-empty">
          This App has no public address now. New Teams can still get it until
          you take it off the Bazaar.
        </p>
      ) : app.listing?.status === "unlisted" ? null : (
        <SchemaForm
          model={model}
          footer={
            <>
              {app.listing ? (
                <p>
                  Changes are for new buyers. Whoever has the App keeps it, and
                  subscribers keep the price they pay now.
                </p>
              ) : null}
              {!paid ? (
                <p>Paid listings aren't available yet. Free listings work.</p>
              ) : !verified ? (
                <p>{sellerCountryNote}</p>
              ) : null}
              <FormFooter
                error={
                  uncertain
                    ? "The listing status is uncertain. Retry the same request."
                    : model.error
                }
              >
                <model.form.Subscribe
                  selector={(state) => ({
                    price: state.values.price,
                    amount: state.values.amount,
                  })}
                >
                  {({ price, amount }) => (
                    <Button
                      type="submit"
                      size="xs"
                      variant="primary"
                      loading={submitting}
                    >
                      {uncertain
                        ? app.listing
                          ? "Try again"
                          : "Retry listing"
                        : price !== "free" && !verified
                          ? "Set up payouts to list"
                          : app.listing
                            ? "Save changes"
                            : price === "free"
                              ? "List for free"
                              : `List for ${dollars(Math.round(Number(amount) * 100))}${price === "monthly" ? " a month" : ""}`}
                    </Button>
                  )}
                </model.form.Subscribe>
              </FormFooter>
            </>
          }
        />
      )}
    </section>
  );
}
