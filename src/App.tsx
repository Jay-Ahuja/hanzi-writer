import { useState } from "react";
import type { HanziDb } from "./db/db.ts";
import { DeckScreen } from "./features/decks/DeckScreen.tsx";
import { NewDeckScreen } from "./features/decks/NewDeckScreen.tsx";
import { HomeScreen } from "./features/home/HomeScreen.tsx";
import { StudyScreen } from "./features/writing/StudyScreen.tsx";

/** Home, a study session of every active deck (no deckId) or of one deck, or making and editing custom decks. */
type Screen =
  | { kind: "home"; notice?: string }
  | { kind: "study"; deckId?: string }
  | { kind: "new-deck" }
  | { kind: "deck"; deckId: string };

export default function App({ db }: { db: HanziDb }) {
  const [screen, setScreen] = useState<Screen>({ kind: "home" });
  const home = (notice?: string) => setScreen({ kind: "home", notice });
  switch (screen.kind) {
    case "study":
      return <StudyScreen db={db} deckId={screen.deckId} onExit={() => home()} />;
    case "new-deck":
      return <NewDeckScreen db={db} onDone={home} />;
    case "deck":
      return <DeckScreen db={db} deckId={screen.deckId} onDone={home} />;
    case "home":
      return (
        <HomeScreen
          db={db}
          notice={screen.notice}
          onStudy={(deckId) => setScreen({ kind: "study", deckId })}
          onNewDeck={() => setScreen({ kind: "new-deck" })}
          onEditDeck={(deckId) => setScreen({ kind: "deck", deckId })}
        />
      );
  }
}
