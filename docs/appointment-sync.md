Appointment history sync runs when the appointment report is fetched. It does
not run at startup or on a timer. Opening the appointment page waits for the
Fetch button before requesting data. Concurrent requests in one server process
share the in-progress sync. The first
run scans the last two days; later runs start two minutes before the last
successful run. A failed run does not advance the checkpoint.

The checkpoint defaults to `.cache/appointment-sync.json`. Set
`APPOINTMENT_SYNC_CHECKPOINT_PATH` to a file on a persistent disk to retain it
across deployment or ephemeral-host replacement. Without a persistent disk, a
replacement host performs the initial two-day scan again. Separate server
instances do not share an in-progress sync.

Intermediate reschedules between fetches may not be observed. The report waits
for a successful sync before reading appointment history; failures can be retried
with Fetch.

Deleting the checkpoint intentionally starts a fresh two-day scan. Invalid or
unreadable checkpoints stop the sync and log an error rather than silently
repeating a full scan. Appointment occurrences remain in shared Supabase storage.
