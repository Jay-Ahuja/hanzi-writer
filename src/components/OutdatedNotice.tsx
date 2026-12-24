/** Shown over any screen once this tab can no longer save (AC26). The screen stays, to copy from. */
export function OutdatedNotice() {
  return (
    <div role="alert" className="outdated">
      <p>Hanzi Writer was updated in another tab. Reload to keep going; nothing is saved until you do.</p>
      <button type="button" className="primary" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  );
}
