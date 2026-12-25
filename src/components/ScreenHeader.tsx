import type { ReactNode, Ref } from "react";
import { Icon } from "./Icon.tsx";

/**
 * The navy band at the top of a screen: its title (its only h1, focusable by script) and, below
 * it, whatever the screen leads with. A screen opened from another one has a Back arrow; the
 * main tabs don't.
 */
export function ScreenHeader({
  title,
  headingRef,
  onBack,
  children,
}: {
  title: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  onBack?(): void;
  children?: ReactNode;
}) {
  return (
    <header className={onBack ? "band screen-header screen-header-sub" : "band screen-header"}>
      <div className="screen-title">
        {onBack && (
          <button type="button" className="icon-button" aria-label="Back" onClick={onBack}>
            <Icon name="back" />
          </button>
        )}
        <h1 tabIndex={-1} ref={headingRef}>
          {title}
        </h1>
      </div>
      {children}
    </header>
  );
}
