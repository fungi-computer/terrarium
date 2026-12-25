import { defineIdFamily } from "@fungi.computer/cairn/id";

export const connectorIds = defineIdFamily({
  family: "tourtois-connector",
  version: 1,
  kinds: {
    request: { prefix: "request" },
    attachment: { prefix: "attachment" },
  },
});
