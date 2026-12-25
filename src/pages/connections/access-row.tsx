import { useSyncExternalStore, type ReactNode } from "react";
import { DataRow } from "@fungi.computer/caps/components/data-list";
import { Field } from "@fungi.computer/caps/components/field";

function subscribe(listener: () => void) {
  const query = window.matchMedia("(max-width: 640px)");
  query.addEventListener("change", listener);
  return () => {
    query.removeEventListener("change", listener);
  };
}
function phoneSnapshot() {
  return window.matchMedia("(max-width: 640px)").matches;
}
/** One Caps field composition shared by Connector and Agent views. */
export function ConnectorAccessRow({
  label,
  icon,
  controls,
  details,
  status,
  groupLabel,
  computer = false,
}: {
  label: ReactNode;
  icon?: ReactNode;
  controls: ReactNode;
  details?: ReactNode;
  status?: string | null;
  groupLabel: string;
  computer?: boolean;
}) {
  const phone = useSyncExternalStore(subscribe, phoneSnapshot, () => false);
  return (
    <DataRow>
      <div
        role="group"
        aria-label={groupLabel}
        className="tourtois-connector-row"
        data-computer={computer}
        data-stacked={phone}
      >
        {/* On a phone every row stacks its label above full-width controls. */}
        <Field
          orientation={phone ? "vertical" : "horizontal"}
          icon={icon ?? undefined}
          label={<strong>{label}</strong>}
        >
          <div className="tourtois-connector-row-controls">{controls}</div>
        </Field>
        {details ? (
          <div className="tourtois-connector-row-details">{details}</div>
        ) : null}
        {status ? <p role="status">{status}</p> : null}
      </div>
    </DataRow>
  );
}
