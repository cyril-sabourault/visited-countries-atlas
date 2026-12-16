import { useEffect, useId, useRef } from 'react';

interface ConfirmDeleteModalProps {
  open: boolean;
  title?: string;
  eyebrow?: string;
  description: string;
  tone?: 'default' | 'danger';
  cancelLabel?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDeleteModal({
  open,
  title = 'Delete this trip?',
  eyebrow,
  description,
  tone = 'default',
  cancelLabel = 'No',
  confirmLabel = 'Yes',
  onConfirm,
  onCancel,
}: ConfirmDeleteModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      onCancel();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [onCancel, open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className={`confirm-modal${tone === 'danger' ? ' is-danger' : ''}`}
      aria-labelledby={titleId}
      aria-describedby={descId}
      {...({ closedby: 'closerequest' } as Record<string, string>)}
    >
      <div className="confirm-modal-body">
        {eyebrow && (
          <div className={`confirm-modal-eyebrow${tone === 'danger' ? ' is-danger' : ''}`}>
            {tone === 'danger' && (
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            )}
            {eyebrow}
          </div>
        )}
        <h1 id={titleId} className="confirm-modal-title">
          {title}
        </h1>
        <p id={descId} className="confirm-modal-desc">
          {description}
        </p>

        <div className="confirm-modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            autoFocus
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="btn btn-danger-confirm"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
