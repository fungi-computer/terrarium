import type { ComputerSizeId } from "@fungi.computer/agar/computer-contracts";
import { computersActions } from "@fungi.computer/agar/settings/computers";
import { SettingsRefusal } from "@fungi.computer/agar/settings";
import {
  SwitchUnavailable,
  type OysterComputersPort,
  type RestartOptions,
  type StopAgreement,
} from "@fungi.computer/tourtois/oyster-computers";
import type { Settings } from "../../settings.js";
import { refusalWords, startWords } from "./refusals.js";

/** A Computer without this switch shows no row for it, not a failure. */
async function switchOf<Reading>(read: () => Promise<Reading>) {
  try {
    return await read();
  } catch (cause) {
    if (cause instanceof SettingsRefusal && cause.code === "unavailable")
      throw new SwitchUnavailable();
    throw cause;
  }
}

/** The Team's Computers over Settings; only what this person may do is there. */
export function computersPort(
  settings: Settings,
  {
    prices,
    onBilling,
  }: Readonly<{
    prices: Readonly<Record<ComputerSizeId, string>> | null;
    onBilling: () => void;
  }>,
): OysterComputersPort {
  const { run, offers } = settings;
  return {
    list: (offset) => run(computersActions.list, { offset }),
    create: async ({ name, size, requestId }) =>
      (
        await refusalWords("The Computer", () =>
          run(
            computersActions.create,
            name === undefined ? { size } : { name, size },
            { requestId },
          ),
        )
      ).computer,
    ...(prices !== null && {
      sizePrices: prices,
      // A host with prices bills running time, idle or not.
      idleMetered: true as const,
      credit: {
        missing: async () => (await run(computersActions.credit, {})).missing,
        add: onBilling,
      },
    }),
    ...(offers(computersActions.state) && {
      state: (computerId: string) =>
        run(computersActions.state, { computerId }),
    }),
    start: async (computerId) => {
      await startWords(() => run(computersActions.start, { computerId }));
    },
    ...(offers(computersActions.stop) && {
      stop: (computerId: string, agreed?: StopAgreement) =>
        refusalWords("The Computer", () =>
          run(computersActions.stop, { computerId, agreed }),
        ),
    }),
    ...(offers(computersActions.restart) && {
      restart: (
        computerId: string,
        runtimeId: string,
        options?: RestartOptions,
      ) =>
        refusalWords("The Computer", () =>
          run(computersActions.restart, { computerId, runtimeId, ...options }),
        ),
    }),
    ...(offers(computersActions.setAppsComputer) && {
      selection: {
        selected: async () =>
          (await run(computersActions.appsComputer, {})).computerId,
        select: async (computerId: string) =>
          (
            await refusalWords("The Computer", () =>
              run(computersActions.setAppsComputer, { computerId }),
            )
          ).computer,
      },
    }),
    internetAccess: async (computerId) =>
      (
        await switchOf(() =>
          run(computersActions.internetAccess, { computerId }),
        )
      ).enabled,
    setInternetAccess: async (computerId, enabled) =>
      (await run(computersActions.setInternetAccess, { computerId, enabled }))
        .enabled,
    keepAwake: async (computerId) =>
      (await switchOf(() => run(computersActions.keepAwake, { computerId })))
        .enabled,
    setKeepAwake: async (computerId, enabled) =>
      (await run(computersActions.setKeepAwake, { computerId, enabled }))
        .enabled,
    ...(offers(computersActions.internetPolicy) && {
      egressPolicy: async () =>
        (await run(computersActions.internetPolicy, {})).status,
    }),
  };
}
