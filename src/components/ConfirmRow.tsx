import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/**
 * An inline "are you sure?" row: takes focus (on its confirm button) when it opens, closes on
 * Escape or Cancel, and gives focus back to `opener`, which stays on screen while it is open.
 */
export function ConfirmRow({
  question,
  children,
  confirmLabel,
  opener,
  busy = false,
  onConfirm,
  onCancel,
}: {
  question: string;
  children?: ReactNode;
  confirmLabel: string;
  opener: RefObject<HTMLElement | null>;
  busy?: boolean;
  onConfirm(): void;
  onCancel(): void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => confirmRef.current?.focus(), []);
  const cancel = () => {
    onCancel();
    opener.current?.focus();
  };
  return (
    <div
      role="group"
      aria-label={question}
      className="confirm-row"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          cancel();
        }
      }}
    >
      <p className="confirm-question">
        <strong>{question}</strong> {children}
      </p>
      <div className="confirm-actions">
        <button
          type="button"
          ref={confirmRef}
          className="danger"
          aria-disabled={busy}
          onClick={() => !busy && onConfirm()}
        >
          {confirmLabel}
        </button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
