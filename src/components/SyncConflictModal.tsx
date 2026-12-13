import { useEffect, useId, useMemo, useRef } from 'react';
import { mergeTrips } from '../domain/tripMerge';
import { useAtlas } from '../state/AtlasContext';

export function SyncConflictModal() {
  const {
    pendingConflict,
    authLoading,
    resolveSyncConflict,
    cancelSyncConflict,
  } = useAtlas();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const descId = useId();

  const open = pendingConflict !== null;

  const mergedCount = useMemo(() => {
    if (!pendingConflict) return 0;
    return mergeTrips(pendingConflict.localTrips, pendingConflict.cloudTrips).length;
  }, [pendingConflict]);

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
      if (!authLoading) {
        void cancelSyncConflict();
      }
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [authLoading, cancelSyncConflict, open]);

  if (!pendingConflict) return null;

  const localCount = pendingConflict.localTrips.length;
  const cloudCount = pendingConflict.cloudTrips.length;
  const localLabel = `${localCount} local ${localCount === 1 ? 'trip' : 'trips'}`;
  const cloudLabel = `${cloudCount} cloud ${cloudCount === 1 ? 'trip' : 'trips'}`;

  return (
    <dialog
      ref={dialogRef}
      className="confirm-modal conflict-modal"
      aria-labelledby={titleId}
      aria-describedby={descId}
      {...({ closedby: 'closerequest' } as Record<string, string>)}
    >
      <div className="confirm-modal-body">
        <div className="panel-eyebrow">Account Sync</div>
        <h2 id={titleId} className="confirm-modal-title">
          Trips found on this device and in your account
        </h2>
        <p id={descId} className="confirm-modal-desc">
          You have <strong>{localLabel}</strong> saved in this browser and{' '}
          <strong>{cloudLabel}</strong> in{' '}
          {pendingConflict.user.email || 'your Google account'}. Choose how to reconcile them:
        </p>

        <div className="conflict-counts" aria-hidden="true">
          <span className="conflict-count-pill">This device · {localLabel}</span>
          <span className="conflict-count-pill is-cloud">Account · {cloudLabel}</span>
        </div>

        <div className="conflict-options">
          <button
            type="button"
            className="conflict-option-btn is-primary"
            disabled={authLoading}
            autoFocus
            onClick={() => void resolveSyncConflict('merge')}
          >
            <span className="conflict-option-title">Merge both</span>
            <span className="conflict-option-desc">
              Keep all cloud trips and add local trips ({mergedCount}{' '}
              {mergedCount === 1 ? 'trip' : 'trips'} total, duplicates skipped).
            </span>
          </button>

          <button
            type="button"
            className="conflict-option-btn"
            disabled={authLoading}
            onClick={() => void resolveSyncConflict('keep-cloud')}
          >
            <span className="conflict-option-title">Keep cloud trips</span>
            <span className="conflict-option-desc">
              Use your {cloudLabel} and discard the {localLabel} on this device.
            </span>
          </button>

          <button
            type="button"
            className="conflict-option-btn is-danger"
            disabled={authLoading}
            onClick={() => void resolveSyncConflict('replace-cloud')}
          >
            <span className="conflict-option-title">Replace cloud with local</span>
            <span className="conflict-option-desc">
              Overwrite your cloud account with this device&apos;s {localLabel}.
            </span>
          </button>
        </div>

        <div className="conflict-footer">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={authLoading}
            onClick={() => void cancelSyncConflict()}
          >
            Cancel sign-in
          </button>
        </div>
      </div>
    </dialog>
  );
}
