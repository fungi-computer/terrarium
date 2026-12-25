import { useState, type ReactNode } from "react";
import { DataRow } from "@fungi.computer/caps/components/data-list";
import { cn } from "@fungi.computer/caps/lib/cn";
import { Disclosure } from "@fungi.computer/caps/components/disclosure";
import { SettingsGroup } from "@fungi.computer/tourtois/settings-item";

/** One Billing panel: a Settings group whose text and rows share one edge. */
export function BillingCard({
  title,
  actions,
  className,
  children,
}: {
  title: string;
  className?: string | undefined;
  /** A figure, or the panel's own button. */
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <SettingsGroup
      padded
      title={title}
      aside={actions ?? undefined}
      className={cn("billing-card", className)}
    >
      {children}
    </SettingsGroup>
  );
}

/** One fact on one 32px line: what it is, and its figure opposite. */
export function BillingRow({
  label,
  title,
  children,
  stacks,
  ...props
}: {
  label: ReactNode;
  /** A name that may be too long for the row, in full on hover. */
  title?: string;
  children: ReactNode;
  "data-testid"?: string;
  "data-binding-usage"?: string;
  /** On a narrow screen the figure takes its own line under the name. */
  stacks?: boolean;
}) {
  return (
    <DataRow
      {...props}
      className={
        stacks === true ? "billing-row billing-row-stacks" : "billing-row"
      }
    >
      <span className="billing-row-label" title={title}>
        {label}
      </span>
      <span className="billing-row-value">{children}</span>
    </DataRow>
  );
}

/** The longer explanation behind a card, one line until it is opened. */
export function BillingDetails({
  summary,
  children,
}: {
  summary: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Disclosure
      size="row"
      open={open}
      onOpenChange={setOpen}
      summary={summary}
      className="billing-details"
    >
      {children}
    </Disclosure>
  );
}
