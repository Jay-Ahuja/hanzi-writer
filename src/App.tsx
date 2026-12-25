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

/** Home, a study session of every active deck (no deckId) or of one deck, making and editing custom decks, weak characters, stats, settings, or about. */
type Screen =
  | { kind: "home"; notice?: string; focus?: string }
  | { kind: "study"; deckId?: string }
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
    case "weak":
      return (
        <WeakCharactersScreen db={db} onPractising={onPractising} onDone={() => home(undefined, "weak")} />
      );
    case "stats":
      return <StatsScreen db={db} onDone={() => home(undefined, "stats")} />;
    case "settings":
      // After an import: the notice, focus on home's heading. Back: focus on Settings.
      return (
        <SettingsScreen
          db={db}
          focus={screen.focus}
          onAbout={() => setScreen({ kind: "about" })}
          onDone={(notice) => home(notice, notice ? "heading" : "settings")}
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
          onStudy={(deckId) => setScreen({ kind: "study", deckId })}
          onNewDeck={() => setScreen({ kind: "new-deck" })}
          onEditDeck={(deckId) => setScreen({ kind: "deck", deckId })}
          onSettings={() => setScreen({ kind: "settings" })}
        />
      );
  }
}
