import { useState, type Dispatch, type SetStateAction } from "react";
import { Disclosure } from "@fungi.computer/caps/components/disclosure";
import { Field, FieldSet } from "@fungi.computer/caps/components/field";
import { Input } from "@fungi.computer/caps/components/input";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList, DataRow } from "@fungi.computer/caps/components/data-list";
import { Checkbox } from "@fungi.computer/caps/components/checkbox";
import { Badge } from "@fungi.computer/caps/components/badge";
import { ConnectorAccessRow } from "./access-row.js";
import type { ApiPreview } from "./queries.js";
import { Alert } from "@fungi.computer/caps/components/alert";

/** Effects stay owner-derived. Each operation uses its primary tag once. */
export function ConnectorOperations({
  preview,
  selected,
  setSelected,
  disabled,
}: {
  preview: ApiPreview;
  selected: string[];
  setSelected: Dispatch<SetStateAction<string[]>>;
  disabled: boolean;
}) {
  const [filter, setFilter] = useState("");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const groups = [
    ...new Set(
      preview.operations.map((op) =>
        op.status === "supported"
          ? (op.tags[0] ?? "Operations")
          : "Unsupported",
      ),
    ),
  ];
  return (
    <FieldSet legend="Operations" disabled={disabled}>
      <>
        <DataList density="compact">
          <ConnectorAccessRow
            label="Filter"
            groupLabel="Filter operations"
            controls={
              <Input
                aria-label="Filter operations"
                value={filter}
                onChange={(event) => {
                  setFilter(event.currentTarget.value);
                }}
                placeholder="Filter operations…"
              />
            }
          />
        </DataList>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            type="button"
            onClick={() => {
              setSelected(
                preview.operations
                  .filter(
                    (op) => op.status === "supported" && op.effect === "read",
                  )
                  .map((op) => JSON.stringify([op.method, op.path])),
              );
            }}
          >
            Select reads
          </Button>
          <Button
            variant="ghost"
            type="button"
            onClick={() => {
              setSelected([]);
            }}
          >
            Clear
          </Button>
        </div>
        <p role="status">
          {selected.length} of {preview.operations.length} selected ·{" "}
          {
            preview.operations.filter(
              (op) =>
                op.status === "supported" &&
                op.effect === "read" &&
                selected.includes(JSON.stringify([op.method, op.path])),
            ).length
          }{" "}
          read ·{" "}
          {
            preview.operations.filter(
              (op) =>
                op.status === "supported" &&
                op.effect === "write" &&
                selected.includes(JSON.stringify([op.method, op.path])),
            ).length
          }{" "}
          write
        </p>
        {selected.length > 64 ? (
          <Alert tone="warning">Choose up to 64 operations.</Alert>
        ) : null}
        {groups.map((tag) => (
          <Disclosure
            key={tag}
            open={!collapsed.includes(tag)}
            onOpenChange={(open) => {
              setCollapsed((current) =>
                open
                  ? current.filter((item) => item !== tag)
                  : [...current, tag],
              );
            }}
            summary={tag}
          >
            <DataList density="compact">
              {preview.operations
                .filter(
                  (op) =>
                    (op.status === "supported"
                      ? (op.tags[0] ?? "Operations")
                      : "Unsupported") === tag,
                )
                .filter((op) =>
                  `${op.name} ${op.method} ${op.path}`
                    .toLowerCase()
                    .includes(filter.toLowerCase()),
                )
                .map((op) => {
                  const key = JSON.stringify([op.method, op.path]);
                  return (
                    <DataRow key={key} className="flex items-center gap-2">
                      <Field
                        className="min-w-0 flex-1"
                        label={
                          <>
                            <Badge variant="quiet">{op.method}</Badge>
                            <span>{op.path}</span>
                            <span>
                              {op.status === "supported"
                                ? op.description || op.name
                                : op.name}
                            </span>
                          </>
                        }
                        {...(op.status === "unsupported"
                          ? { description: `Unsupported: ${op.reason}` }
                          : {})}
                        orientation="inline"
                      >
                        <Checkbox
                          aria-label={`Select ${op.method} ${op.path}`}
                          checked={selected.includes(key)}
                          disabled={op.status === "unsupported"}
                          onChange={(event) => {
                            const checked = event.currentTarget.checked;
                            setSelected((current) =>
                              checked
                                ? [...current, key]
                                : current.filter((item) => item !== key),
                            );
                          }}
                        />
                      </Field>
                      {op.status === "supported" ? (
                        <Badge variant="quiet">
                          {op.effect === "write" ? "Write" : "Read"}
                        </Badge>
                      ) : null}
                    </DataRow>
                  );
                })}
            </DataList>
          </Disclosure>
        ))}
      </>
    </FieldSet>
  );
}
