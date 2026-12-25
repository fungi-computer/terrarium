import { computersActions } from "@fungi.computer/agar/settings/computers";
import { OysterComputers } from "@fungi.computer/tourtois/oyster-computers";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { ComputerDetails, detailActions } from "./computer-details.js";
import { computersKeys } from "./keys.js";
import { computersPort } from "./port.js";

/** Every Computer of the Team, what each may do, and a form for a new one. */
export function ComputersPage({ onBilling }: { onBilling: () => void }) {
  const settings = useSettings();
  const priced = settings.offers(computersActions.prices);
  const prices = useQuery({
    enabled: priced,
    queryKey: computersKeys.prices(),
    queryFn: ({ signal }) =>
      settings.run(computersActions.prices, {}, { signal }),
    staleTime: Number.POSITIVE_INFINITY,
  });
  // A host that doesn't bill Computers offers no prices.
  const hourly = priced ? prices.data?.hourly : null;
  const port = useMemo(
    () =>
      hourly === undefined
        ? null
        : computersPort(settings, { prices: hourly, onBilling }),
    [hourly, onBilling, settings],
  );
  if (port === null) return <LoadState name="Your Computers" query={prices} />;
  return (
    <OysterComputers
      // One App window belongs to one Team, so its cache needs no Team id.
      teamId="own"
      port={port}
      onChanged={() => undefined}
      {...(detailActions.some((action) => settings.offers(action)) && {
        details: (computer) => <ComputerDetails computer={computer} />,
      })}
    />
  );
}
