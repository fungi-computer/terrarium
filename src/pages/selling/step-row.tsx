import { Button } from "@fungi.computer/caps/components/button";
import { DataRow } from "@fungi.computer/caps/components/data-list";
import { cn } from "@fungi.computer/caps/lib/cn";
import type { ReactNode } from "react";
import { AppIcon } from "@fungi.computer/tourtois/app-icon";
import { HostLink } from "../shared/host-link.js";
import { failed } from "../shared/notice.js";
import type { SellingStep } from "./queries.js";

const steps = {
  build: { state: "Not built yet", link: "Build it ↗" },
  address: { state: "No public address", link: "Give it an address ↗" },
  offline: { state: "Its address is off", link: "Bring it online ↗" },
  newer: { state: "A newer version is installed", link: "Publish it ↗" },
} as const;

/** Which next steps could not be read, why, and the way to read them again. */
export function MissingSteps({
  unavailable,
  onRetry,
}: Readonly<{
  unavailable: readonly { part: string; cause: string }[] | undefined;
  onRetry: () => void;
}>) {
  if (unavailable === undefined) return null;
  return (
    <div role="alert" className="tourtois-settings-notice">
      {unavailable.map(({ part, cause }) => (
        <p key={part}>{failed(`${part} couldn't load`, new Error(cause))}</p>
      ))}
      <Button size="xs" variant="ghost" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/** The line an owned App and its state share, as in a listed App's row. */
function OwnedAppRow({
  app,
  state,
  listing,
  wraps = false,
  children,
}: {
  app: Pick<SellingStep, "name" | "icon" | "roles">;
  state: string;
  listing?: ReactNode;
  /** The ways on are too wide for a phone, so they take a second line there. */
  wraps?: boolean;
  /** The ways on. */
  children: ReactNode;
}) {
  return (
    <DataRow className="tourtois-settings-step flex flex-wrap items-center justify-end gap-x-xs p-0">
      <span
        className={cn(
          "flex min-h-8 flex-1 items-center gap-xs px-xs",
          wraps ? "min-w-72" : "min-w-0",
        )}
      >
        <span
          className="grid size-7 shrink-0 place-items-center [&_:is(svg,.caps-monogram)]:size-5"
          aria-hidden="true"
        >
          <AppIcon roles={app.roles} icon={app.icon} />
        </span>
        <span className="min-w-0 truncate text-[0.75rem] font-semibold">
          {app.name}
        </span>
        <span className="ms-auto min-w-0 truncate ps-xs text-xs text-(--stipe-fg-muted)">
          {state}
        </span>
        {listing === undefined ? null : (
          <span className="shrink-0 ps-xs">{listing}</span>
        )}
      </span>
      <span className="flex min-h-8 items-center gap-xs pe-xs">{children}</span>
    </DataRow>
  );
}

/** An App the Team took off the Bazaar, and the way to put it back. */
export function TakenOffRow({
  app,
  onPutBack,
}: {
  app: Pick<SellingStep, "name" | "icon" | "roles">;
  onPutBack: () => void;
}) {
  return (
    <OwnedAppRow app={app} state="Taken off the Bazaar">
      <Button
        size="xs"
        variant="outline"
        aria-label={`Put ${app.name} back`}
        onClick={onPutBack}
      >
        Put back
      </Button>
    </OwnedAppRow>
  );
}

/**
 * An owned App, what it is waiting for, and the way to do that. Its first line
 * is laid out like a listed App's row; the ways on wrap under it on a phone.
 */
export function StepRow({
  app,
  onOpenListing,
  listing,
}: {
  app: SellingStep;
  /** How its listing stands, when it has one. */
  listing?: ReactNode;
  /** Absent for an App that has no listing to open yet. */
  onOpenListing?: (() => void) | undefined;
}) {
  const { state, link } = steps[app.step];
  return (
    <OwnedAppRow app={app} state={state} listing={listing} wraps>
      {onOpenListing === undefined ? null : (
        <Button
          size="xs"
          variant="outline"
          aria-label={`Open the listing for ${app.name}`}
          onClick={onOpenListing}
        >
          Listing
        </Button>
      )}
      <HostLink
        href={app.releasesUrl}
        label={`${link.replace(" ↗", "")}: ${app.name}`}
        text={link}
      />
    </OwnedAppRow>
  );
}
