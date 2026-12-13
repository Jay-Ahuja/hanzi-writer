/**
 * Whether the app runs installed (from the home screen) rather than in a browser tab: the
 * display-mode media query, or iOS Safari's own flag. Installed web apps keep their storage
 * (spec: storage eviction).
 */
export function isInstalled(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}
