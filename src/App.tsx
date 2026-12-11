import { useState } from "react";
import type { HanziDb } from "./db/db.ts";
import { HomeScreen } from "./features/home/HomeScreen.tsx";
import { StudyScreen } from "./features/writing/StudyScreen.tsx";

/** Home, or a study session of every active deck (no deckId) or of one deck. */
type Screen = { kind: "home" } | { kind: "study"; deckId?: string };

export default function App({ db }: { db: HanziDb }) {
  const [screen, setScreen] = useState<Screen>({ kind: "home" });
  return screen.kind === "study" ? (
    <StudyScreen db={db} deckId={screen.deckId} onExit={() => setScreen({ kind: "home" })} />
  ) : (
    <HomeScreen db={db} onStudy={(deckId) => setScreen({ kind: "study", deckId })} />
  );
}
