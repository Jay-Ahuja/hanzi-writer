import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { updateOnOpen } from "./db/hskUpdates.ts";
import { createDb } from "./db/db.ts";
import { watchForUpgrade } from "./db/upgradeWatch.ts";

const db = createDb();
const upgradeWatch = watchForUpgrade(db);
updateOnOpen(db);

if (import.meta.env.DEV || import.meta.env.VITE_E2E === "1") {
  const { installTestHooks } = await import("./dev/testHooks.ts");
  await installTestHooks(db);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App db={db} upgradeWatch={upgradeWatch} />
  </StrictMode>,
);
