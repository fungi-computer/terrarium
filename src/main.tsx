import { mountApp } from "@fungi.computer/agar-browser/react";
import { createQueryClient } from "@fungi.computer/agar/query";
import "@fungi.computer/caps/fonts.css";
import { SettingsApp } from "./settings-app.js";
import "./settings.css";

const root = document.getElementById("settings-root");
if (!root) throw new Error("Settings root is missing");

const queryClient = createQueryClient();
mountApp(root, { name: "Settings", queryClient }, (state) => (
  <SettingsApp state={state} />
));
