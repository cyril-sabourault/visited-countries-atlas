import { useEffect, useId, useRef } from 'react';

interface ConfirmDeleteModalProps {
  open: boolean;
  title?: string;
  description: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDeleteModal({
  open,
  title = 'Delete this trip?',
  description,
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
      className="confirm-modal"
      aria-labelledby={titleId}
      aria-describedby={descId}
      {...({ closedby: 'closerequest' } as Record<string, string>)}
    >
      <div className="confirm-modal-body">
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
            No
          </button>
          <button
            type="button"
            className="btn btn-danger-confirm"
            onClick={onConfirm}
          >
            Yes
          </button>
        </div>
      </div>
    </dialog>
  );
}
