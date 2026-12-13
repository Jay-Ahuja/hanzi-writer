import { useState } from "react";
import type { HanziDb } from "./db/db.ts";
import { DeckScreen } from "./features/decks/DeckScreen.tsx";
import { NewDeckScreen } from "./features/decks/NewDeckScreen.tsx";
import { HomeScreen } from "./features/home/HomeScreen.tsx";
import { SettingsScreen } from "./features/settings/SettingsScreen.tsx";
import { StudyScreen } from "./features/writing/StudyScreen.tsx";

/** Home, a study session of every active deck (no deckId) or of one deck, making and editing custom decks, or settings. */
type Screen =
  | { kind: "home"; notice?: string; focus?: string }
  | { kind: "study"; deckId?: string }
  | { kind: "new-deck" }
  | { kind: "deck"; deckId: string }
  | { kind: "settings" };

export default function App({ db }: { db: HanziDb }) {
  const [screen, setScreen] = useState<Screen>({ kind: "home" });
  const home = (notice?: string, focus?: string) => setScreen({ kind: "home", notice, focus });
  switch (screen.kind) {
    case "study":
      return <StudyScreen db={db} deckId={screen.deckId} onExit={() => home()} />;
    case "new-deck":
      // Saved: the notice, focus on home's heading. Cancelled: back on New deck.
      return <NewDeckScreen db={db} onDone={(notice) => home(notice, notice ? "heading" : "new-deck")} />;
    case "deck":
      return (
        <DeckScreen
          db={db}
          deckId={screen.deckId}
          onDone={(notice) => home(notice, notice ? "heading" : `edit-${screen.deckId}`)}
        />
      );
    case "settings":
      // After an import: the notice, focus on home's heading. Back: focus on Settings.
      return <SettingsScreen db={db} onDone={(notice) => home(notice, notice ? "heading" : "settings")} />;
    case "home":
      return (
        <HomeScreen
          db={db}
          notice={screen.notice}
          focus={screen.focus}
          onStudy={(deckId) => setScreen({ kind: "study", deckId })}
          onNewDeck={() => setScreen({ kind: "new-deck" })}
          onEditDeck={(deckId) => setScreen({ kind: "deck", deckId })}
          onSettings={() => setScreen({ kind: "settings" })}
        />
      );
  }
}
