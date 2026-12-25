import { defineIdFamily } from "@fungi.computer/cairn/id";

const requestIds = defineIdFamily({
  family: "settings-app-request",
  version: 1,
  kinds: { request: { prefix: "request" } },
});

/** The name of one press; sending it again repeats that change, not another. */
export const newRequestId = () => requestIds.request.generate();
