import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

/**
 * A panel opened by a button: opening moves focus to the panel's first control; Escape and
 * `close` close it and give focus back to the button. The button may be taken off screen while
 * the panel is open. Put `openerRef` and `aria-expanded={open}` on the button, `panelRef` and
 * `onKeyDown` on the panel.
 */
export function useDisclosure<Panel extends HTMLElement>() {
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<Panel>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    else if (wasOpen.current) openerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  const onKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    setOpen(false);
  }, []);
  return { open, toggle, close, openerRef, panelRef, onKeyDown };
}
