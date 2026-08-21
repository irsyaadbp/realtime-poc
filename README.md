# Live Score Realtime POC

Throwaway Next.js POC for comparing the open-page realtime path of:

- Firebase RTDB
- Cloud Firestore
- Custom DB + Server-Sent Events (SSE)

FCM is mocked. The backend webhook calls `sendMockFcm()` after the event is persisted; an open detail page writes `logMockFcm()` to the browser console as a simulation. The POC does not call Firebase Messaging or require FCM credentials.

## Perbandingan tiga jalur POC

| Aspek | Firebase RTDB | Cloud Firestore | Custom DB + SSE |
|---|---|---|---|
| Penyimpanan utama / source of truth | **Plus:** current DB tidak perlu dimigrasikan; RTDB menjadi event projection realtime. **Minus:** event tersimpan di current DB dan RTDB; butuh dual-write, idempotency, retry, dan reconciliation. Menjadikan RTDB satu-satunya source berarti migrasi data/query. | **Plus:** current DB tetap bisa canonical; Firestore menjadi projection dokumen realtime dengan model query lebih kaya. **Minus:** tetap duplicate data dan dual-write; menjadikan Firestore satu-satunya source berarti migrasi. | **Plus:** satu DB dapat menjadi single source untuk history, query, reporting, dan halaman match. **Minus:** tim mengelola schema, migration, backup, dan API sendiri. |
| Data awal saat halaman dibuka | **Plus:** `onChildAdded()` membaca event lama lalu event baru pada satu path. **Minus:** desain path dan RTDB Security Rules perlu disiplin; query lebih terbatas dari SQL. | **Plus:** `onSnapshot()` mengirim snapshot awal lalu perubahan berikutnya. **Minus:** collection/query, index, dan Firestore Security Rules perlu dirancang; initial snapshot memakai read. | **Plus:** BE dapat memberi history lewat API dengan auth, filter, dan pagination. **Minus:** perlu menjaga urutan antara history request dan stream agar tidak ada event yang hilang. |
| Realtime saat halaman terbuka | **Plus:** fan-out, reconnect, dan listener dikelola Firebase SDK. **Minus:** biaya/limit terutama dipengaruhi download dan koneksi. | **Plus:** listener dan fan-out dikelola Firebase SDK; cocok untuk data berbasis dokumen/query. **Minus:** biaya dipengaruhi read/write/delete, index-entry read, storage, dan network. | **Plus:** `EventSource` standar; payload, auth, retry, dan DB bebas dikontrol BE. **Minus:** koneksi, reconnect, timeout, scale-out, dan pub/sub lintas instance menjadi tanggung jawab BE. |
| Vendor webhook | **Plus:** sesudah canonical persist, BE append ke path RTDB. **Minus:** partial failure antar DB perlu outbox/retry pada production. | **Plus:** sesudah canonical persist, BE write dokumen event Firestore. **Minus:** risiko partial failure dan kebutuhan outbox/retry sama dengan RTDB. | **Plus:** persist sekali lalu publish SSE; tidak ada database realtime mirror. **Minus:** publish harus setelah commit; multi-instance perlu broker/pub-sub. |
| Mobile/background | **Plus:** FCM tetap dapat dipakai di ekosistem Firebase. **Minus:** RTDB bukan push notification. | **Plus:** FCM tetap dapat dipakai dengan Firebase project yang sama. **Minus:** Firestore bukan push notification. | **Plus:** tetap dapat memakai FCM dari BE sendiri. **Minus:** SSE berhenti saat aplikasi disuspend/tertutup. |
| Paling sesuai ketika | Delivery managed cepat lebih penting daripada menghindari projection data. | Membutuhkan managed Firebase realtime dengan model dokumen/query yang lebih fleksibel daripada RTDB. | Current DB/SQL harus tetap satu-satunya source dan tim siap mengoperasikan realtime transport. |

**Keputusan POC:** current DB adalah canonical source. RTDB dan Firestore adalah append-only realtime projection; Custom DB + SSE tetap memakai current DB sebagai single source. Pada production pilih **satu** realtime strategy, bukan tri-write seperti POC.

Perbandingan ini adalah arsitektur, bukan estimasi harga. Semua hasil perbandingan POC dirangkum pada README ini.

## Architecture Design

The detailed sequence swimlanes are available in [Realtime architecture swimlanes](docs/architecture/realtime-swimlanes.md). They use the same lanes for every option: **Vendor -> BE -> FCM (for push notification) -> Database -> FE**.

```text
Vendor webhook
  -> BE validates and normalizes ScoreEvent
  -> Custom DB saves the canonical event
  -> POC fan-out: Firebase RTDB + Cloud Firestore + SSE
  -> FCM mock is called once when notification policy matches
  -> FE receives the open-page update from its selected realtime connection
```

For production, the vendor still calls one webhook endpoint, but BE enables only one delivery branch: **RTDB**, **Cloud Firestore**, or **Custom DB + SSE**. FCM remains independent of the realtime transport.
## Run

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000`.

- `/rtdb` -> `/rtdb/detail/:matchId`: Firebase RTDB listener.
- `/firestore` -> `/firestore/detail/:matchId`: Cloud Firestore listener.
- `/sse` -> `/sse/detail/:matchId`: canonical history API, then SSE listener for future events.

Without the browser Firebase configuration, RTDB and Firestore each use a labelled mock stream. The Custom DB + SSE path uses its explicit in-memory fallback when the POC database connection is not configured.

## Test a random vendor event

The POC uses one browser-friendly webhook to generate one random vendor-style event and intentionally drive all three paths.

1. Open `/rtdb/detail/demo-match` in Browser A and Browser B.
2. Open `/firestore/detail/demo-match` in Browser C and Browser D.
3. Open `/sse/detail/demo-match` in Browser E and Browser F.
4. Open `http://localhost:3000/webhook/demo-match` in any tab.

The webhook persists the canonical event once, appends it to RTDB, writes it to Firestore, publishes it to SSE clients with the same match ID, and invokes the backend FCM mock once. RTDB and Firestore load their saved event feed from their own listener snapshot; SSE first gets canonical history from `GET /api/matches/:id/events`, then appends live events. This GET endpoint is intentionally unauthenticated for the POC only.

Production still uses one vendor webhook, but enables only the selected realtime strategy. It does not intentionally write the same event to RTDB, Firestore, and SSE.

## Direct FE connections

| Backend | FE connection | Protect with |
|---|---|---|
| Firebase RTDB | `onChildAdded()` event-feed listener | Firebase RTDB Security Rules |
| Cloud Firestore | `onSnapshot()` collection listener | Firestore Security Rules |
| Custom DB + SSE | `EventSource` to our backend | Backend authentication/authorization |

The vendor never calls a browser directly. Its webhook calls our backend, which validates, persists, and fan-outs the event.

## Configure Firebase RTDB and Cloud Firestore

Copy `.env.example` to `.env.local`. The same Firebase web app values are used by both Firebase options:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
NEXT_PUBLIC_FIREBASE_DATABASE_URL=https://YOUR_DATABASE.firebasedatabase.app
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
```

`NEXT_PUBLIC_FIREBASE_DATABASE_URL` is required for RTDB only. Firestore uses API key, project ID, app ID, and the same server-only service account. Enable both services in Firebase console and configure RTDB Rules and Firestore Rules separately. The service-account secret must never use a `NEXT_PUBLIC_` prefix and is unrelated to FCM.

## Configure the POC database

Set the server-only database connection used by the POC adapter in `.env.local`:

```env
DATABASE_URL=postgresql://...
```

Never expose this value with a `NEXT_PUBLIC_` prefix. Production can replace this POC adapter with the platform's own PostgreSQL, MySQL, or other database.

## What this POC answers

- Can two browsers independently subscribe to the same match for all three paths?
- Does one vendor-style webhook reach RTDB, Firestore, and SSE after persistence?
- Is the managed RTDB or Firestore projection worth the duplicate data versus Custom DB + SSE?

It does not measure production throughput/cost, validate vendor signatures, provide multi-instance SSE pub/sub, or send real FCM messages.