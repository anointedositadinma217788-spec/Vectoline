import { useEffect, useRef } from "react";

/** Small yes/no dialog. Cancel has focus first, so Enter never confirms by
 *  accident; Escape and the scrim cancel. */
export default function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    // capture + stop: while modal, no key reaches the canvas shortcuts
    // (Delete/Ctrl+Z/arrows would edit the selection behind the dialog);
    // the focused button's own Enter/Space activation still runs
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      } else if (e.key === "Tab") {
        // two buttons: keep focus inside the dialog
        e.preventDefault();
        (document.activeElement === cancelRef.current ? confirmRef : cancelRef).current?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      back?.focus?.();
    };
  }, [onCancel]);

  return (
    <>
      <div className="vl-export-scrim" onClick={onCancel} />
      <div className="vl-confirm" role="alertdialog" aria-modal="true" aria-labelledby="vl-confirm-title" aria-describedby={message ? "vl-confirm-msg" : undefined}>
        <h2 id="vl-confirm-title" className="vl-confirm-title">{title}</h2>
        {message && <p id="vl-confirm-msg" className="vl-confirm-msg">{message}</p>}
        <div className="vl-confirm-actions">
          <button ref={cancelRef} className="vl-btn" onClick={onCancel}>Cancel</button>
          <button ref={confirmRef} className={`vl-btn ${danger ? "danger" : "primary"}`} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </>
  );
}
