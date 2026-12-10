Appointment history sync runs at server startup and every 15 minutes. The first
run scans the last two days; later runs start two minutes before the last
successful run. A failed run does not advance the checkpoint.

The checkpoint defaults to `.cache/appointment-sync.json`. Set
`APPOINTMENT_SYNC_CHECKPOINT_PATH` to a file on a persistent disk to retain it
across deployment or ephemeral-host replacement. Without a persistent disk, a
replacement host performs the initial two-day scan again. Each server instance
has its own timer; run one reporting server to avoid duplicate sync work.

Deleting the checkpoint intentionally starts a fresh two-day scan. Invalid or
unreadable checkpoints stop the sync and log an error rather than silently
repeating a full scan. Appointment occurrences remain in shared Supabase storage.
