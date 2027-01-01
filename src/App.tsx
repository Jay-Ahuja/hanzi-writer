import { useState, useSyncExternalStore } from "react";
import type { HanziDb } from "./db/db.ts";
import { OutdatedNotice } from "./components/OutdatedNotice.tsx";
import { TabBar, type Tab } from "./components/TabBar.tsx";
import type { UpgradeWatch } from "./db/upgradeWatch.ts";
import { AboutScreen } from "./features/about/AboutScreen.tsx";
import { DeckScreen } from "./features/decks/DeckScreen.tsx";
import { NewDeckScreen } from "./features/decks/NewDeckScreen.tsx";
import { HomeScreen } from "./features/home/HomeScreen.tsx";
import { SettingsScreen } from "./features/settings/SettingsScreen.tsx";
import { StatsScreen } from "./features/stats/StatsScreen.tsx";
import { WeakCharactersScreen } from "./features/weak/WeakCharactersScreen.tsx";
import { StudyScreen } from "./features/writing/StudyScreen.tsx";
import { unlockSound } from "./features/writing/webAudio.ts";
import { WordPractice } from "./features/writing/WordPractice.tsx";

/** Home, a study session or practice of every active deck (no deckId) or of one deck, making and editing custom decks, weak characters, stats, settings, or about. */
type Screen =
  | { kind: "home"; notice?: string; focus?: string }
  | { kind: "study"; deckId?: string; more?: boolean }
  | { kind: "practice"; deckId?: string; cardIds?: string[] }
  | { kind: "new-deck" }
  | { kind: "deck"; deckId: string }
  | { kind: "weak" }
  | { kind: "stats" }
  | { kind: "settings"; focus?: "about" }
  | { kind: "about" };

/** The current screen, under a notice once another tab has upgraded the database (AC26). */
export default function App({ db, upgradeWatch }: { db: HanziDb; upgradeWatch: UpgradeWatch }) {
  const outdated = useSyncExternalStore(upgradeWatch.subscribe, upgradeWatch.outdated);
  return (
    <>
      {outdated && <OutdatedNotice />}
      <CurrentScreen db={db} />
    </>
  );
}

const isTab = (kind: Screen["kind"]): kind is Tab =>
  kind === "home" || kind === "weak" || kind === "stats" || kind === "settings";

function CurrentScreen({ db }: { db: HanziDb }) {
  const [screen, setScreen] = useState<Screen>({ kind: "home" });
  // Practising weak characters fills the screen, like a study session.
  const [practising, setPractising] = useState(false);
  const { kind } = screen;
  return (
    <>
      <ScreenView db={db} screen={screen} setScreen={setScreen} onPractising={setPractising} />
      {isTab(kind) && !practising && (
        <TabBar
          current={kind}
          onSelect={(tab) => setScreen(tab === "home" ? { kind: "home", focus: "heading" } : { kind: tab })}
        />
      )}
    </>
  );
}

function ScreenView({
  db,
  screen,
  setScreen,
  onPractising,
}: {
  db: HanziDb;
  screen: Screen;
  setScreen(screen: Screen): void;
  onPractising(practising: boolean): void;
}) {
  const home = (notice?: string, focus?: string) => setScreen({ kind: "home", notice, focus });
  switch (screen.kind) {
    case "study":
      return (
        <StudyScreen
          db={db}
          deckId={screen.deckId}
          more={screen.more}
          onExit={() => home()}
          onPractise={(cardIds) => setScreen({ kind: "practice", deckId: screen.deckId, cardIds })}
        />
      );
    case "practice":
      return (
        <WordPractice
          db={db}
          deckId={screen.deckId}
          cardIds={screen.cardIds}
          onExit={() => home(undefined, "heading")}
        />
      );
    case "new-deck":
      // Saved: the notice, focus on home's heading. Cancelled: back on New deck.
      return <NewDeckScreen db={db} onDone={(notice) => home(notice, notice ? "heading" : "new-deck")} />;
    case "deck":
      return (
        <DeckScreen
          db={db}
          deckId={screen.deckId}
          onDone={(notice) => home(notice, notice ? "heading" : `deck-${screen.deckId}`)}
        />
      );
    case "weak":
      return <WeakCharactersScreen db={db} onPractising={onPractising} />;
    case "stats":
      return <StatsScreen db={db} />;
    case "settings":
      return (
        <SettingsScreen
          db={db}
          focus={screen.focus}
          onAbout={() => setScreen({ kind: "about" })}
          onImported={(notice) => home(notice, "heading")}
        />
      );
    case "about":
      return <AboutScreen onDone={() => setScreen({ kind: "settings", focus: "about" })} />;
    case "home":
      return (
        <HomeScreen
          db={db}
          notice={screen.notice}
          focus={screen.focus}
          onStudy={(options) => {
            unlockSound(); // in the tap itself: iOS allows sound only from there
            setScreen({ kind: "study", ...options });
          }}
          onPractise={(deckId) => {
            unlockSound();
            setScreen({ kind: "practice", deckId });
          }}
          onNewDeck={() => setScreen({ kind: "new-deck" })}
          onEditDeck={(deckId) => setScreen({ kind: "deck", deckId })}
          onSettings={() => setScreen({ kind: "settings" })}
        />
      );
  }
}
