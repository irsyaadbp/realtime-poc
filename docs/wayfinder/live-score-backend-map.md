# Live Score Backend Evaluation - Wayfinder Map

## Destination

Choose and document a backend architecture for a live-score web platform that updates connected clients in near real time, can later support a mobile app, and has a clear path to event notifications when the app is backgrounded or closed. The route ends with a decision-ready comparison and scoped POCs for the shortlisted solutions.

## Notes

Domain: live sports scores and match events.

Current expectation: live updates are required while the web platform is open. Notifications while the web/app is closed are deferred, but the future mobile architecture must not make them difficult.

Candidate families: Firebase Realtime Database + FCM, Cloud Firestore + FCM, and a custom database/API + SSE/WebSocket + FCM pipeline.

## Decisions so far

- Firebase RTDB is the managed event-feed baseline.
- Cloud Firestore is the managed Firebase alternative when document/query modelling is more valuable than RTDB's simple tree.
- SSE is a delivery transport, not a database or a push-notification solution; closed-app notifications require a platform push service.

## Pricing comparison (initial)

Prices below are current list-price reference points in USD and are not a workload estimate. The POC must measure actual event payload size, update frequency, and concurrent connections.

### Monthly workload assumption

- 10 matches per day.
- 30-day month.
- 300 matches per month.
- Each match has one live score stream.
- Pricing comparison is monthly.

The number of matches alone does not determine the bill. A useful workload formula is:

`monthly client deliveries = 300 matches x updates per match x viewers receiving each update`

For example, 300 matches x 100 updates x 100 viewers produces 3,000,000 client deliveries before protocol overhead, reconnects, initial snapshots, and non-live queries. This is illustrative, not a production forecast.

| Option | Realtime/data starting point | Push notification cost/path | Main cost driver |
|---|---|---|---|
| Firebase RTDB + FCM | RTDB pricing centers on stored data and bytes downloaded to clients; free allowance and prices must be rechecked at decision time. | FCM is the push layer for future mobile/web push. | Downloaded bytes, storage, concurrent connections, ingestion compute. |
| Cloud Firestore + FCM | Firestore billing measures document reads/writes/deletes, index-entry reads, storage, and network. | The same FCM push path can be used. | Listener reads, writes, index reads, storage, network, ingestion compute. |
| Custom DB + SSE + FCM | Database, API runtime, open connections, monitoring, and egress are chosen/priced by the provider. | FCM remains the push layer. | Always-on compute, open connections, egress, broker/pub-sub, operations. |

Important: FCM is independent from the database. You can use it with RTDB, Firestore, or a custom backend. FCM is not needed for live updates while a web page is open.

### Vendor data ingestion assumption

Vendor callbacks terminate at our backend, never browser clients:

`vendor webhook/callback -> verify + acknowledge -> deduplicate/order -> persist current score -> publish selected realtime strategy -> FCM worker`

The ingestion layer handles vendor retries, duplicate event IDs, out-of-order events, corrections, and periodic resyncs. It is shared by Firebase RTDB, Cloud Firestore, and Custom DB + SSE.

## Not yet specified

- Peak concurrent viewers, update frequency, average viewers per match, and retention period.
- Vendor feed rules for ingestion, deduplication, ordering, and corrections.
- Authentication, roles, and whether clients may subscribe directly to backend data.
- Mobile stack and notification policy.
- Acceptance thresholds for freshness, reconnect behavior, consistency, cost, and operational effort.

## Out of scope

- Production infrastructure or mobile notification credentials during architecture selection.
- Complete sports-data provider integration before the realtime backend shape is selected.