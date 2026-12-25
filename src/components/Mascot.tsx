export type Mood = "happy" | "cheer" | "sad" | "sleep";

/**
 * The app's panda, drawn here (no image file). Decorative: hidden from screen readers, so
 * whatever it reacts to must also be said in text. CSS moves it (see `.mascot` in index.css).
 */
export function Mascot({ mood = "happy", className = "" }: { mood?: Mood; className?: string }) {
  const armsUp = mood === "cheer";
  return (
    <svg className={`mascot mascot-${mood} ${className}`} viewBox="0 0 120 128" aria-hidden="true">
      <ellipse className="mascot-shadow" cx="60" cy="122" rx="34" ry="5" />
      <g className="mascot-body">
        {/* legs, body, arms */}
        <g className="mascot-dark">
          <ellipse cx="43" cy="113" rx="13" ry="9" />
          <ellipse cx="77" cy="113" rx="13" ry="9" />
        </g>
        <rect className="mascot-white" x="30" y="62" width="60" height="50" rx="26" />
        <path className="mascot-dark" d="M31 80c0-14 10-20 29-20s29 6 29 20c-8 5-18 7-29 7s-21-2-29-7z" />
        <g className="mascot-dark">
          {armsUp ? (
            <>
              <rect x="12" y="50" width="16" height="36" rx="8" transform="rotate(-32 20 68)" />
              <rect x="92" y="50" width="16" height="36" rx="8" transform="rotate(32 100 68)" />
            </>
          ) : (
            <>
              <rect x="22" y="70" width="16" height="32" rx="8" transform="rotate(14 30 86)" />
              <rect x="84" y="66" width="16" height="32" rx="8" transform="rotate(-38 92 82)" />
            </>
          )}
        </g>
        {/* a writing brush in the right paw */}
        <g transform={armsUp ? "translate(108 44) rotate(24)" : "translate(104 74) rotate(18)"}>
          <rect className="mascot-brush" x="-3" y="-26" width="6" height="40" rx="3" />
          <path className="mascot-dark" d="M-5 -26c0-8 5-10 5-18 0 8 5 10 5 18z" />
        </g>
        {/* head */}
        <g className="mascot-head">
          <g className="mascot-dark">
            <circle cx="28" cy="17" r="13" />
            <circle cx="92" cy="17" r="13" />
          </g>
          <rect className="mascot-white" x="18" y="8" width="84" height="64" rx="32" />
          <g className="mascot-dark">
            <ellipse cx="41" cy="40" rx="13" ry="15" transform="rotate(28 41 40)" />
            <ellipse cx="79" cy="40" rx="13" ry="15" transform="rotate(-28 79 40)" />
          </g>
          {mood === "cheer" || mood === "sleep" ? (
            <g className="mascot-lids">
              <path d={mood === "cheer" ? "M35 42q7-9 13 0" : "M35 39q7 7 13 0"} />
              <path d={mood === "cheer" ? "M72 42q7-9 13 0" : "M72 39q7 7 13 0"} />
            </g>
          ) : (
            <g className="mascot-eyes">
              <circle className="mascot-eye" cx="43" cy="40" r="7" />
              <circle className="mascot-eye" cx="77" cy="40" r="7" />
              <circle className="mascot-pupil" cx="45" cy="41" r="4" />
              <circle className="mascot-pupil" cx="75" cy="41" r="4" />
            </g>
          )}
          <g className="mascot-cheeks">
            <circle cx="30" cy="55" r="5" />
            <circle cx="90" cy="55" r="5" />
          </g>
          <ellipse className="mascot-dark" cx="60" cy="50" rx="5" ry="3.5" />
          {mood === "cheer" ? (
            <path className="mascot-mouth" d="M51 56h18c0 7-4 10-9 10s-9-3-9-10z" />
          ) : (
            <path className="mascot-smile" d={mood === "sad" ? "M54 63q6-6 12 0" : "M53 57q7 7 14 0"} />
          )}
          {mood === "sad" && <path className="mascot-tear" d="M38 52c4 6 4 10 0 10s-4-4 0-10z" />}
        </g>
      </g>
      {mood === "sleep" && (
        <g className="mascot-z">
          <path d="M100 6h10l-10 11h10" />
          <path d="M112 -8h7l-7 8h7" />
        </g>
      )}
    </svg>
  );
}
