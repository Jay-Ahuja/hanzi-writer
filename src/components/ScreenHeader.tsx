import type { ReactNode, Ref } from "react";
import { Icon } from "./Icon.tsx";

/** A screen's title (its only h1, focusable by script) with the Back arrow before it. */
export function ScreenHeader({
  children,
  headingRef,
  onBack,
}: {
  children: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  onBack?(): void;
}) {
  return (
    <header className="screen-header">
      {onBack && (
        <button type="button" className="icon-button" aria-label="Back" onClick={onBack}>
          <Icon name="back" />
        </button>
      )}
      <h1 tabIndex={-1} ref={headingRef}>
        {children}
      </h1>
    </header>
  );
}
