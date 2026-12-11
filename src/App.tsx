import { useState } from "react";
import type { HanziDb } from "./db/db.ts";
import { HomeScreen } from "./features/home/HomeScreen.tsx";
import { StudyScreen } from "./features/writing/StudyScreen.tsx";

type Screen = "home" | "study";

export default function App({ db }: { db: HanziDb }) {
  const [screen, setScreen] = useState<Screen>("home");
  return screen === "study" ? (
    <StudyScreen db={db} onExit={() => setScreen("home")} />
  ) : (
    <HomeScreen db={db} onStudy={() => setScreen("study")} />
  );
}
