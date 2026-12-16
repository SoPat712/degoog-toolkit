Engine quality dashboard
========================
Requires degoog 0.26.0+ with the native interceptor observe(EngineRunReport) hook.
Official engine and degoog code are not modified.

Open !eq. An optional argument selects the
period: !eq 6h. Periods: 1h, 6h, 24h, 48h, 7d.

Access
------
Sign in to the normal degoog admin panel, then open the dashboard. Both data
and JSON download endpoints validate that session against /api/settings/auth
on loopback for every request, following the official 4play dashboard pattern.
Cookies and the native x-settings-token header are supported. Session secrets
are never read from disk, retained by this extension, or put in URLs.

Cross-site browser requests are rejected. Missing/expired sessions receive 401;
auth service failures receive 503 and no statistics. Its public command output is
an empty UI shell; statistics are fetched only through protected routes. No
external services, third-party scripts, browser telemetry uploads, or
metrics-ingestion routes exist.

Instances without an admin password: degoog started with
DEGOOG_DANGEROUSLY_NO_PASSWORD leaves its whole admin area open, so there is no
session to check. The dashboard stays locked there unless "Open without an admin
password" is turned on in its settings (off by default). With it on, anyone who
can reach the instance can view, download and clear the statistics, as they can
already change every setting. The option only applies while degoog itself reports
that no login is required: an instance with a password or a login plugin still
requires an admin session, and a public instance (DEGOOG_PUBLIC_INSTANCE) without
a password stays locked.

Clear history
-------------
Use Clear history in the dashboard header to start fresh. A confirmation names
the scope: every engine, search type and period, regardless of the active filters.
Cancel leaves history intact. Clearing requires the same admin session and a
same-origin POST; there is no public reset endpoint. The empty history is saved
atomically before success is shown, and a failed write preserves the old data.
Recording continues with new calls when enabled; engine and collection settings
are unchanged. A clear cannot be undone; download JSON first if you need a copy.
An unsafe/corrupt history file is preserved and cannot be cleared through this UI.

Settings
--------
Settings → Plugins shows two rows. The Engine quality recorder row's on/off
switch pauses and resumes collection without deleting history; degoog keeps
that hook on its own row, and only shows a switch on a row with a setting, so
the row carries a short "What it records" note. The recorder is a passive
interceptor: it never rewrites a query, changes settings, or runs searches.
The Engine quality dashboard row holds the rest. Retention defaults to 48
hours and is capped at 336 hours; history is only pruned once the saved
retention is known, so a restart keeps everything inside it. Default period
controls the opening view. Open without an admin password is described under
Access. Turning the dashboard row off also stops recording.

Metrics
-------
One request means one degoog engine execution, not every HTTP request made
inside it. Cache replays are counted separately and never enter live latency,
failure, or empty-response rates. A successful zero-result response is empty,
not failed. Failed includes timeout, network, blocked, CAPTCHA, rate limit,
parse error, interstitial and unknown failure categories reported by core.

Average response time includes all live calls, including failures. p95 is an
estimated histogram upper bound (shown with <=); overflow is shown as >10 min.
Average result count and empty rate use successful live calls only. Periods
use hourly buckets and include the partly overlapping oldest/current hour.
The activity chart groups long periods into up to 48 visual bars. Retention
limits and recording/storage failures are visible in the dashboard. Hover,
focus, or tap a bar for its interval, live calls, successes and failures. The
tooltip and keyboard focus remain in place during live refreshes.

An aggregate such as SearXNG may report success while some internal providers
failed; those internal failures are not available in the native report. Core
does not report caller-abandoned runs. History starts at installation and is
not reconstructed from search history or historical logs.

Persistence and privacy
-----------------------
File: <DEGOOG_DATA_DIR>/engine-quality-dashboard/history.json
Default: <degoog working directory>/data/engine-quality-dashboard/history.json

Only engine identity/type, hourly counters, latency histograms, generic failure
category/HTTP status and timestamps are stored. Raw error reasons are dropped
because they can contain query strings, URLs or secrets. No queries, result
URLs, request bodies, IPs or admin credentials are recorded.

The directory uses mode 0700; the file uses 0600. Writes are serialized and use
a synced temporary file and atomic rename. One shared writer is reused within
the server process across capability initialization/plugin refreshes. Statistics
are buffered for up to five seconds; an abrupt process kill can lose that last
buffer. A corrupt/unsafe file is preserved and collection pauses visibly rather
than replacing history with an empty file. Storage-write failures remain visible
while counters stay in memory for recovery. Engine/type entries are capped at
256; reports beyond capacity are counted and shown as dropped.

This lightweight file store supports one degoog process per data directory.
Do not share it between independent replicas. Use a shared transactional store
before deploying this extension across replicas.

Disable/uninstall the extension through the Store to stop using it. Its history
directory is separate from installed extension files, so Store updates do not
replace the history. Back up that directory with your server's normal data.
