import { useEffect, useRef } from "react";

interface Link {
  name: string;
  url: string;
}

const CC_BY_SA: Link = { name: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" };

/** Everything the app ships that isn't its own (public/data/SOURCES.md has the details). */
const SOURCES: { what: string; source: Link; licence: Link }[] = [
  {
    what: "English meanings and the add-words dictionary",
    source: { name: "CC-CEDICT", url: "https://cc-cedict.org/wiki/" },
    licence: CC_BY_SA,
  },
  {
    what: "HSK word lists and pinyin",
    source: { name: "HSK-3.0", url: "https://github.com/krmanik/HSK-3.0" },
    licence: CC_BY_SA,
  },
  {
    what: "Meanings matched to HSK words",
    source: {
      name: "complete-hsk-vocabulary",
      url: "https://github.com/drkameleon/complete-hsk-vocabulary",
    },
    licence: { name: "MIT", url: "https://github.com/drkameleon/complete-hsk-vocabulary#license" },
  },
  {
    what: "Character meanings and radicals",
    source: { name: "Make Me a Hanzi", url: "https://github.com/skishore/makemeahanzi" },
    licence: { name: "LGPL", url: "https://www.gnu.org/licenses/lgpl-3.0.html" },
  },
  {
    what: "Stroke drawings",
    source: { name: "hanzi-writer-data", url: "https://github.com/chanind/hanzi-writer-data" },
    licence: {
      name: "Arphic Public License",
      url: `${import.meta.env.BASE_URL}strokes/ARPHICPL.TXT`,
    },
  },
];

/** A new tab, so an installed app (which has no back button) isn't left. */
function NewTabLink({ name, url }: Link) {
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {name}
    </a>
  );
}

/** About (spec "Data sources", AC27): credits the data the app is built on, as its licences ask. */
export function AboutScreen({ onDone }: { onDone(): void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <main className="app">
      <h1 tabIndex={-1} ref={headingRef}>
        About
      </h1>
      <p>
        Hanzi Writer is a free, personal app for practising handwritten Chinese. Your words and progress stay
        in this browser.
      </p>
      <h2>Data sources</h2>
      <p>
        The app is built on other people's work. Word lists and meanings were shortened and corrected for it;
        the changed versions keep their source's licence. Links open in a new tab.
      </p>
      <ul className="sources" aria-label="Data sources">
        {SOURCES.map(({ what, source, licence }) => (
          <li key={source.name}>
            <span>{what}</span>
            <span className="source-links">
              <NewTabLink {...source} />
              <NewTabLink {...licence} />
            </span>
          </li>
        ))}
      </ul>
      <p>
        Strokes are drawn and checked by{" "}
        <NewTabLink name="Hanzi Writer" url="https://github.com/chanind/hanzi-writer" /> (MIT), a library this
        app is named after but not made by.
      </p>
      <div className="actions">
        <button type="button" onClick={onDone}>
          Back
        </button>
      </div>
    </main>
  );
}
