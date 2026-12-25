import { Icon, type IconName } from "./Icon.tsx";

export type Tab = "home" | "weak" | "stats" | "settings";

const TABS: { tab: Tab; label: string; icon: IconName }[] = [
  { tab: "home", label: "Learn", icon: "home" },
  { tab: "weak", label: "Weak characters", icon: "target" },
  { tab: "stats", label: "Stats", icon: "chart" },
  { tab: "settings", label: "Settings", icon: "gear" },
];

/** The app's main places: a bar along the bottom of a phone, a column at the side of a wide window. */
export function TabBar({ current, onSelect }: { current: Tab; onSelect(tab: Tab): void }) {
  return (
    <nav className="tabs" aria-label="Main">
      {TABS.map(({ tab, label, icon }) => (
        <button
          key={tab}
          type="button"
          className="tab"
          data-focus={tab === "home" ? undefined : tab}
          aria-current={tab === current ? "page" : undefined}
          onClick={() => tab !== current && onSelect(tab)}
        >
          <Icon name={icon} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
