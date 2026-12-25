import { teamActions } from "@fungi.computer/agar/settings/team";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { Input } from "@fungi.computer/caps/components/input";
import {
  SettingsGroup,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { descriptionKey, useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { failed, notice } from "../shared/notice.js";
import { useQuestion } from "../shared/use-question.js";
import { teamKeys } from "./keys.js";

/** The Team's own limit, repeated so the field stops there. */
const nameLimit = 80;

const detailsKey = teamKeys.details();

/** What the Team is called and where it lives. Only a manager gets fields. */
export function NameAndAddress() {
  const settings = useSettings();
  const details = useQuery({
    queryKey: detailsKey,
    queryFn: ({ signal }) => settings.run(teamActions.details, {}, { signal }),
  });
  const { name, handle } = details.data ?? {};
  return (
    <SettingsGroup title="Name and address">
      <LoadState name="Your Team" query={details} />
      {name === undefined || handle === undefined ? null : (
        <DataList density="compact" aria-label="Name and address">
          {settings.offers(teamActions.rename) ? (
            <NameRow key={name} name={name} />
          ) : (
            <SettingsRow title="Team name" end={name} />
          )}
          {settings.offers(teamActions.checkAddress) ? (
            <AddressRow key={handle} handle={handle} />
          ) : (
            <SettingsRow title="Address" end={<code>@{handle}</code>} />
          )}
        </DataList>
      )}
    </SettingsGroup>
  );
}

function NameRow({ name }: { name: string }) {
  const settings = useSettings();
  const cache = useQueryClient();
  const [draft, setDraft] = useState(name);
  const next = draft.trim();
  const rename = useMutation({
    mutationFn: (value: string) =>
      settings.run(teamActions.rename, { name: value }),
    onSuccess: async () => {
      notice.done("Team name saved.");
      await Promise.all(
        [detailsKey, descriptionKey, teamKeys.history("team")].map((queryKey) =>
          cache.invalidateQueries({ queryKey }),
        ),
      );
    },
    onError: (cause) => {
      notice.failed("The Team name wasn't saved", cause);
    },
  });
  const ready =
    next !== "" &&
    next !== name &&
    Array.from(next).length <= nameLimit &&
    !rename.isPending;
  return (
    <SettingsRow
      title="Team name"
      detail="The name people see."
      end={
        <form
          className="tourtois-settings-row-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) rename.mutate(next);
          }}
        >
          <Input
            aria-label="Team name"
            value={draft}
            maxLength={nameLimit}
            autoComplete="off"
            disabled={rename.isPending}
            onChange={(event) => {
              setDraft(event.currentTarget.value);
            }}
          />
          <Button type="submit" size="xs" variant="outline" disabled={!ready}>
            Save
          </Button>
        </form>
      }
    />
  );
}

/** The value once a person stopped typing. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [value]);
  return settled;
}

function AddressRow({ handle }: { handle: string }) {
  const settings = useSettings();
  const cache = useQueryClient();
  const [draft, setDraft] = useState(handle);
  const wanted = useSettled(draft);
  const check = useQuery({
    queryKey: teamKeys.address(wanted),
    queryFn: ({ signal }) =>
      settings.run(teamActions.checkAddress, { handle: wanted }, { signal }),
    enabled: wanted !== "",
    placeholderData: (previous) => previous,
    retry: false,
  });
  const answered =
    draft !== handle && wanted === draft && !check.isPlaceholderData;
  // The host asks first: at a new address people may have to sign in again,
  // and it takes this desktop there.
  const change = useQuestion(teamActions.changeAddress, {
    done: "Team address saved. Old links keep working.",
    failed: "The address wasn't changed",
    onDone: () => cache.invalidateQueries({ queryKey: detailsKey }),
  });
  const ready = answered && check.data?.available === true && !change.isPending;
  const suggestion = check.data?.suggestion ?? null;
  return (
    <SettingsRow
      title="Address"
      detail="Old links keep working."
      end={
        <form
          className="tourtois-settings-row-form tourtois-settings-address"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) change.mutate({ handle: draft });
          }}
        >
          <span role={check.isError ? "alert" : "status"}>
            {!answered ? null : check.isError ? (
              failed("This address can't be used", check.error)
            ) : check.data?.available === true ? (
              "Available"
            ) : suggestion === null ? (
              "Taken"
            ) : (
              <>
                Taken.{" "}
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    setDraft(suggestion);
                  }}
                >
                  Use {suggestion}
                </Button>
              </>
            )}
          </span>
          <div>
            <Input
              aria-label="Team address"
              aria-invalid={
                answered && (check.isError || check.data?.available === false)
              }
              value={draft}
              maxLength={32}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={change.isPending}
              onChange={(event) => {
                setDraft(event.currentTarget.value.trim().toLowerCase());
              }}
            />
            {check.data?.domain ? <span>.{check.data.domain}</span> : null}
          </div>
          <Button
            type="submit"
            size="xs"
            variant="outline"
            aria-label="Save address"
            disabled={!ready}
          >
            Save
          </Button>
        </form>
      }
    />
  );
}
