# Live Score Realtime POC

[ID](#id) | [EN](#en)

<a id="id"></a>

# Bahasa Indonesia

## Ringkasan

POC Next.js ini membandingkan tiga cara mengirim pembaruan skor langsung ketika halaman pertandingan sedang terbuka:

- Firebase Realtime Database (RTDB)
- Cloud Firestore
- Custom database + Server-Sent Events (SSE)

FCM pada POC ini hanya mock. Backend webhook memanggil `sendMockFcm()` setelah event tersimpan. Halaman detail memanggil `logMockFcm()` ke browser console untuk mensimulasikan notifikasi yang diterima. POC tidak memanggil Firebase Messaging dan tidak membutuhkan kredensial FCM.

## Perbandingan tiga jalur POC

| Aspek | Firebase RTDB | Cloud Firestore | Custom DB + SSE |
| --- | --- | --- | --- |
| Penyimpanan utama / source of truth | **Plus:** database saat ini tetap source of truth. **Minus:** RTDB menjadi projection kedua, jadi perlu dual-write dan rekonsiliasi. | **Plus:** database saat ini tetap source of truth. **Minus:** Firestore menjadi projection kedua, jadi perlu dual-write dan rekonsiliasi. | **Plus:** satu custom database tetap menjadi source of truth. **Minus:** backend harus mengelola endpoint SSE dan kapasitas koneksi. |
| Data awal saat halaman dibuka | Client membaca snapshot match dari RTDB. | Client membaca snapshot match dari Firestore. | FE meminta riwayat dan snapshot lewat API dari custom database. |
| Realtime saat halaman terbuka | Firebase listener langsung ke RTDB. | Firebase listener langsung ke Firestore. | `EventSource` membuka koneksi ke endpoint SSE backend. |
| Webhook vendor | Backend menyimpan event canonical, lalu menulis projection ke RTDB. | Backend menyimpan event canonical, lalu menulis projection ke Firestore. | Backend menyimpan event canonical, lalu mem-publish event ke klien SSE. |
| Multi-instance / scale-out | Firebase mengelola fan-out listener; backend dapat memiliki banyak instance. | Firebase mengelola fan-out listener; backend dapat memiliki banyak instance. | **Keterbatasan POC:** bus SSE ada di memory satu instance. Produksi memerlukan broker bersama, misalnya Durable Object, Redis Pub/Sub, atau layanan realtime. |
| Aplikasi mobile / background | Listener hanya berguna saat aplikasi aktif. Gunakan FCM untuk notifikasi background. | Listener hanya berguna saat aplikasi aktif. Gunakan FCM untuk notifikasi background. | SSE hanya berguna saat aplikasi aktif. Gunakan FCM untuk notifikasi background. |
| Paling cocok untuk | Implementasi cepat dengan sinkronisasi client sederhana. | Query dokumen yang lebih kaya dan ekosistem Firebase. | Database yang sudah ada, kontrol penuh, dan tetap single source of truth. |

**Keputusan POC:** database saat ini adalah penyimpanan canonical. RTDB dan Firestore adalah projection append-only untuk dibandingkan. Jalur Custom DB + SSE tetap single source of truth.

Dalam produksi, pilih **satu** strategi delivery realtime. Webhook bersama di POC menulis ke ketiganya hanya agar perbandingan side-by-side lebih mudah. FCM adalah concern terpisah untuk pengguna yang tidak sedang membuka aplikasi.

## Desain arsitektur

Diagram swimlane lengkap tersedia di [Realtime architecture swimlanes](docs/architecture/realtime-swimlanes.md). Diagram menggunakan lane `Vendor`, `BE`, `FCM (for push notification)`, `Database`, dan `FE`.

Alur bersama pada POC:

```text
Vendor -> GET /webhook/:matchId -> Backend
Backend -> persist score event ke custom database
Backend -> sendMockFcm() -> FCM mock
Backend -> RTDB / Firestore / SSE untuk perbandingan POC
FE -> membaca snapshot atau history -> berlangganan realtime ketika detail terbuka
```

Pada produksi, `Backend -> RTDB / Firestore / SSE` diganti dengan satu jalur yang dipilih. FCM tetap dipanggil dari backend setelah event penting tersimpan, bukan dari FE.

Bus SSE POC hanya mengenal koneksi pada Worker instance yang sama. Saat scale-out, publish event ke broker bersama agar semua instance dapat meneruskan event ke koneksi SSE miliknya.

## Menjalankan POC

```bash
pnpm install
pnpm dev
```

Buka salah satu halaman berikut:

- `http://localhost:3000/rtdb`
- `http://localhost:3000/firestore`
- `http://localhost:3000/sse`

Setiap halaman daftar membawa Anda ke detail dinamis sesuai `matchId`.

## Menguji event vendor acak

Buka detail match yang sama di dua browser atau dua tab, lalu panggil endpoint berikut dari browser:

```text
http://localhost:3000/webhook/<matchId>
```

Contoh:

```text
http://localhost:3000/webhook/match-001
```

Endpoint `GET` tersebut membuat event skor acak, menyimpannya ke custom database, memanggil mock FCM, dan menjalankan ketiga jalur realtime POC. Pada produksi, vendor biasanya memanggil webhook `POST` yang tervalidasi; `GET` dipakai di sini supaya mudah didemokan dari browser.

Untuk membandingkan koneksi secara side-by-side, buka dua detail match pada setiap jalur:

- Browser A dan B: `/rtdb/detail/<matchId>`
- Browser C dan D: `/firestore/detail/<matchId>`
- Browser E dan F: `/sse/detail/<matchId>`

SSE bersifat independen per browser. Saat detail SSE dibuka terlambat, FE terlebih dahulu memuat history dari database, lalu menerima event baru melalui stream.

## Koneksi FE langsung

| Jalur | Koneksi FE | Peran backend |
| --- | --- | --- |
| RTDB | Firebase client SDK langsung ke RTDB | Menerima webhook, menyimpan canonical event, dan menulis projection RTDB. |
| Firestore | Firebase client SDK langsung ke Firestore | Menerima webhook, menyimpan canonical event, dan menulis projection Firestore. |
| Custom DB + SSE | FE memanggil API history lalu membuka SSE ke backend | Menerima webhook, menyimpan event, dan mem-publish SSE. |

Aturan keamanan Firebase harus membatasi data yang dapat dibaca client. Service account hanya boleh dipakai di backend.

## Konfigurasi Firebase RTDB dan Cloud Firestore

Salin `.env.example` menjadi `.env.local`, lalu isi nilai Firebase Anda:

```dotenv
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
NEXT_PUBLIC_FIREBASE_DATABASE_URL=https://YOUR_DATABASE.firebasedatabase.app
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
```

`NEXT_PUBLIC_FIREBASE_DATABASE_URL` hanya diperlukan oleh RTDB. Firestore memakai tiga nilai `NEXT_PUBLIC_FIREBASE_*` pertama dan service account yang sama di backend.

Aktifkan RTDB dan Firestore pada project Firebase yang sama. Buat rules yang terpisah untuk keduanya. Jangan pernah expose `FIREBASE_SERVICE_ACCOUNT_JSON` ke browser atau commit file `.env.local`.

## Konfigurasi database POC

Masukkan connection string database utama ke `.env.local`:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
```

POC menggunakan adapter database yang dapat diarahkan ke PostgreSQL. Untuk produksi, adapter ini dapat diganti dengan PostgreSQL, MySQL, atau database lain tanpa mengubah kontrak webhook dan SSE.

## Yang dijawab POC ini

- Apakah RTDB, Firestore, dan SSE memberi pengalaman update langsung yang benar saat halaman detail terbuka?
- Apakah history tetap muncul ketika pengguna terlambat membuka halaman SSE?
- Apakah satu event vendor dapat disimpan lalu diteruskan ke jalur realtime yang dipilih?
- Bagaimana FCM dipisahkan dari koneksi realtime untuk aplikasi yang sedang aktif?

POC ini belum mengukur biaya produksi, jumlah koneksi maksimum, retry webhook vendor, autentikasi pengguna, observability, atau push notification nyata.

---

<a id="en"></a>

# English

## Overview

This Next.js POC compares three ways to deliver live-score updates while a match page is open:

- Firebase Realtime Database (RTDB)
- Cloud Firestore
- Custom database + Server-Sent Events (SSE)

FCM is mocked in this POC. The webhook backend calls `sendMockFcm()` after persisting an event. A detail page calls `logMockFcm()` in the browser console to simulate receipt. The POC does not call Firebase Messaging or require FCM credentials.

## Three POC paths compared

| Aspect | Firebase RTDB | Cloud Firestore | Custom DB + SSE |
| --- | --- | --- | --- |
| Primary storage / source of truth | **Pro:** the current database remains canonical. **Con:** RTDB is a second projection, requiring dual writes and reconciliation. | **Pro:** the current database remains canonical. **Con:** Firestore is a second projection, requiring dual writes and reconciliation. | **Pro:** one custom database remains canonical. **Con:** the backend must manage the SSE endpoint and connection capacity. |
| Initial data when a page opens | The client reads the match snapshot from RTDB. | The client reads the match snapshot from Firestore. | FE requests history and a snapshot through an API from the custom database. |
| Open-page realtime | A Firebase listener connects directly to RTDB. | A Firebase listener connects directly to Firestore. | `EventSource` opens a connection to the backend SSE endpoint. |
| Vendor webhook | The backend persists the canonical event, then writes an RTDB projection. | The backend persists the canonical event, then writes a Firestore projection. | The backend persists the canonical event, then publishes it to SSE clients. |
| Multi-instance / scale-out | Firebase manages listener fan-out; the backend can run multiple instances. | Firebase manages listener fan-out; the backend can run multiple instances. | **POC limitation:** the SSE bus is in one instance memory. Production needs a shared broker, such as a Durable Object, Redis Pub/Sub, or a realtime service. |
| Mobile app / background | The listener only helps while the app is active. Use FCM for background notifications. | The listener only helps while the app is active. Use FCM for background notifications. | SSE only helps while the app is active. Use FCM for background notifications. |
| Best fit | Fast implementation with straightforward client synchronization. | Richer document queries and the Firebase ecosystem. | An existing database, full control, and a single source of truth. |

**POC decision:** the current database is canonical storage. RTDB and Firestore are append-only projections for comparison. The Custom DB + SSE path keeps a single source of truth.

In production, choose **one** realtime delivery strategy. The shared POC webhook writes to all three only to make side-by-side comparison easy. FCM is a separate concern for users who are not actively viewing the app.

## Architecture design

The full swimlane diagrams are available in [Realtime architecture swimlanes](docs/architecture/realtime-swimlanes.md). They use the lanes `Vendor`, `BE`, `FCM (for push notification)`, `Database`, and `FE`.

The shared POC flow is:

```text
Vendor -> GET /webhook/:matchId -> Backend
Backend -> persist score event to the custom database
Backend -> sendMockFcm() -> FCM mock
Backend -> RTDB / Firestore / SSE for the POC comparison
FE -> read a snapshot or history -> subscribe while the detail page is open
```

In production, replace `Backend -> RTDB / Firestore / SSE` with the one selected path. FCM remains a backend call after an important event is persisted, never a call from FE.

The POC SSE bus only knows connections in the same Worker instance. At scale, publish to a shared broker so every instance can fan out the event to its own SSE connections.

## Run the POC

```bash
pnpm install
pnpm dev
```

Open one of these pages:

- `http://localhost:3000/rtdb`
- `http://localhost:3000/firestore`
- `http://localhost:3000/sse`

Each list page opens a dynamic detail page for its selected `matchId`.

## Test a random vendor event

Open the same match detail in two browsers or tabs, then visit this endpoint in a browser:

```text
http://localhost:3000/webhook/<matchId>
```

For example:

```text
http://localhost:3000/webhook/match-001
```

The `GET` endpoint creates a random score event, persists it to the custom database, calls the FCM mock, and exercises all three POC realtime paths. In production, a vendor normally calls a validated `POST` webhook; `GET` is used here for easy browser demos.

To compare connections side by side, open two match details for every path:

- Browsers A and B: `/rtdb/detail/<matchId>`
- Browsers C and D: `/firestore/detail/<matchId>`
- Browsers E and F: `/sse/detail/<matchId>`

SSE is independent per browser. When an SSE detail page opens late, FE first loads history from the database, then receives new events through the stream.

## Direct FE connections

| Path | FE connection | Backend role |
| --- | --- | --- |
| RTDB | Firebase client SDK connects directly to RTDB | Receives the webhook, persists the canonical event, and writes the RTDB projection. |
| Firestore | Firebase client SDK connects directly to Firestore | Receives the webhook, persists the canonical event, and writes the Firestore projection. |
| Custom DB + SSE | FE calls the history API, then opens SSE to the backend | Receives the webhook, persists the event, and publishes SSE. |

Firebase security rules must restrict what a client may read. A service account belongs only on the backend.

## Configure Firebase RTDB and Cloud Firestore

Copy `.env.example` to `.env.local`, then provide your Firebase values:

```dotenv
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
NEXT_PUBLIC_FIREBASE_DATABASE_URL=https://YOUR_DATABASE.firebasedatabase.app
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
```

`NEXT_PUBLIC_FIREBASE_DATABASE_URL` is required only by RTDB. Firestore uses the first three `NEXT_PUBLIC_FIREBASE_*` values and the same backend service account.

Enable RTDB and Firestore in the same Firebase project. Create separate rules for each. Never expose `FIREBASE_SERVICE_ACCOUNT_JSON` to the browser or commit `.env.local`.

## Configure the POC database

Put the primary database connection string in `.env.local`:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
```

The POC uses a database adapter that can target PostgreSQL. In production, that adapter can target PostgreSQL, MySQL, or another database without changing the webhook and SSE contracts.

## What this POC answers

- Do RTDB, Firestore, and SSE provide correct live updates while a detail page is open?
- Does history still appear when a user opens an SSE page late?
- Can one vendor event be persisted and then delivered through the selected realtime path?
- How is FCM kept separate from the active-app realtime connection?

This POC does not yet measure production cost, maximum connections, vendor webhook retries, user authentication, observability, or real push notifications.