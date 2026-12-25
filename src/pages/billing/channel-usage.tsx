import { failureMessage } from "@fungi.computer/agar/errors";
import { billingActions } from "@fungi.computer/agar/settings/billing";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { useQuery } from "@tanstack/react-query";
import { useSettings } from "../../settings.js";
import { BillingCard, BillingRow } from "./billing-card.js";
import { exactMoney } from "./money.js";
import { billingKey } from "./queries.js";

const channelNames = new Map([
  ["web", "Website"],
  ["event", "Incoming events"],
  ["discord", "Discord"],
  ["email", "Email"],
  ["game", "Game"],
]);

/** A website by its address; another channel has no name of its own. */
function lineName(provider: string, label: string): string {
  const name = channelNames.get(provider) ?? provider;
  return label === provider
    ? name
    : `${name} · ${label.replaceAll("https://", "")}`;
}

/** One usage line per channel binding over the last thirty days. */
export function ChannelUsageCard({ className }: { className?: string }) {
  const settings = useSettings();
  const usage = useQuery({
    queryKey: billingKey("channels"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.channels, {}, { signal }),
  });
  const lines = usage.data?.lines ?? [];
  if (!usage.isPending && !usage.isError && lines.length === 0) return null;
  return (
    <BillingCard title="Channels · last 30 days" className={className}>
      {usage.isPending ? <p role="status">Loading channel usage…</p> : null}
      {usage.isError ? (
        <p role="alert" className="text-error">
          {failureMessage("Channel usage couldn't load", usage.error)}
        </p>
      ) : null}
      <DataList density="compact" aria-label="Channel usage">
        {lines.map((line) => (
          <BillingRow
            key={line.id}
            data-binding-usage={line.id}
            label={lineName(line.provider, line.label)}
            title={lineName(line.provider, line.label)}
          >
            {exactMoney(line.usd)} · {line.tokens.toLocaleString()} tokens ·{" "}
            {line.messages.toLocaleString()} messages
            {line.blockedToolCalls === 0
              ? null
              : ` · ${line.blockedToolCalls.toLocaleString()} blocked tool calls`}
          </BillingRow>
        ))}
      </DataList>
    </BillingCard>
  );
}
