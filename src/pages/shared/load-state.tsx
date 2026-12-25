import type { UseQueryResult } from "@tanstack/react-query";
import { failed } from "./notice.js";
import { Button } from "@fungi.computer/caps/components/button";

/** A read that is on its way or failed: one line, with a way to try again. */
export function LoadState({
  name,
  query,
}: {
  /** What loads, such as "Your invitations". */
  name: string;
  query: Pick<UseQueryResult, "isPending" | "error" | "refetch">;
}) {
  if (query.error !== null)
    return (
      <div role="alert" className="tourtois-settings-notice">
        <p>{failed(`${name} couldn't load`, query.error)}</p>
        <Button size="xs" variant="ghost" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  return query.isPending ? (
    <p role="status" className="tourtois-settings-empty">
      Loading…
    </p>
  ) : null;
}
