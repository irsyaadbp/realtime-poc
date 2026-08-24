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

## Benchmark realtime: banyak penonton bersamaan

Runner benchmark membuka halaman detail nyata di Chrome/Edge dengan profile sementara yang terpisah, lalu membuat event vendor otomatis. Browser melapor hanya ketika listener di FE menerima event; jadi angka latency adalah **event dibuat sampai browser menerima event**, bukan sekadar waktu respons endpoint.

```bash
# Semua jalur: default 3 penonton per jalur (9 tab) dan 5 event
pnpm benchmark

# Satu jalur saja
pnpm benchmark:rtdb
pnpm benchmark:firestore
pnpm benchmark:sse

# Beban yang direkomendasikan untuk laptop developer: 10 penonton per jalur (30 tab), 10 event
pnpm exec node scripts/benchmark.mjs --viewers=10 --events=10
```

Runner otomatis menyalakan Next.js bila `http://localhost:3000` belum aktif, membuka tab, menunggu listener siap, mengirim webhook dengan `matchId` unik, dan menyimpan JSON mentah ke `benchmark-results/` (di-ignore Git). `--viewers` dibatasi 1–20 per jalur agar desktop tetap responsif. Untuk benchmark kapasitas sungguhan gunakan load-test terpisah dan environment staging; browser-tab test ini memverifikasi pengalaman FE, fan-out, dan delivery rate.

### Hasil benchmark POC terbaru

Dilakukan **24 Agustus 2026, 10:02:24 WIB** di `localhost`, menggunakan satu proses Next.js, profile Chrome terisolasi, 3 penonton per jalur (9 tab), dan 5 webhook event. Firebase dan database POC yang dikonfigurasi benar-benar dipakai. Angka ini bukan SLA dan tidak mewakili latency pengguna lintas negara atau multi-instance Cloudflare.

| Jalur | Delivery | Latency min / p50 / p95 / max | Catatan |
| --- | ---: | ---: | --- |
| Firebase RTDB | 15/15 (100%) | 992 / 1.134 / 3.682 / 3.682 ms | Listener RTDB di browser menerima seluruh event. |
| Cloud Firestore | 15/15 (100%) | 931 / 1.108 / 3.691 / 3.691 ms | Listener Firestore di browser menerima seluruh event. |
| Custom DB + SSE | 15/15 (100%) | 646 / 685 / 2.962 / 2.962 ms | SSE dipublish tepat setelah event canonical tersimpan. |
| Respons webhook POC | 5 event | p50 1.233 ms; p95/max 3.778 ms | Webhook tetap menunggu dua projection Firebase selesai; ini **bukan** latency SSE. |

Pada POC, canonical event disimpan dahulu. SSE kemudian dipublish, sedangkan write RTDB dan Firestore berjalan paralel. Karena itu perbandingan delivery tidak lagi dibias-kan oleh urutan write serial. Hasil SSE yang lebih cepat di sini hanya berarti jalurnya lebih pendek pada laptop dan network benchmark ini; jangan menyimpulkan SSE akan selalu lebih cepat di produksi.

## Estimasi biaya realtime: 10 match/hari

**Asumsi model biaya (incremental realtime):** 10 match/hari × 90 event/match × 30 hari = **27.000 event/bulan** (328.500/tahun). Diasumsikan ada 100 penonton aktif untuk setiap match dan payload event rata-rata 1 KiB, sehingga sekitar **2,7 juta delivery/bulan** (32,85 juta/tahun) atau sekitar **2,7 GB payload/bulan**. Ini sengaja tidak memasukkan snapshot awal, reconnect, heartbeat, observability, pajak, dan biaya database canonical yang tetap diperlukan pada arsitektur POC.

| Jalur | Estimasi 1 bulan | Estimasi 1 tahun | Dasar perhitungan dan batasan |
| --- | ---: | ---: | --- |
| Firebase RTDB + FCM | **~US$0** | **~US$0** | ~2,7 GB download masih di bawah kuota 10 GB/bulan; storage event jauh di bawah 1 GB. Di atas kuota, RTDB adalah US$1/GB download dan US$5/GB-month storage. FCM tidak berbiaya langsung. |
| Cloud Firestore + FCM | **~US$0,36** | **~US$4,32** | 2,7 juta document-read delivery/bulan. Setelah kuota 50 ribu read/hari (1,5 juta/bulan), ~1,2 juta read dibayar × US$0,03/100 ribu. 900 write/hari masih di bawah kuota 20 ribu/hari; egress 2,7 GB masih di bawah 10 GiB/bulan. FCM tidak berbiaya langsung. |
| Custom DB + SSE di Cloudflare Workers | **mulai ~US$5 + database/broker** | **mulai ~US$60 + database/broker** | Workers Paid memiliki minimum US$5/bulan serta kuota request/CPU; database canonical dan broker multi-instance (jika dibutuhkan) adalah biaya terpisah. Ini cocok bila database sudah ada, bukan estimasi all-in. |
| Custom DB + SSE pada satu VM kecil | **~US$12+** | **~US$144+** | Contoh baseline 1 vCPU / 2 GiB VM. Ini belum HA, backup terkelola, monitoring, atau broker; bukan rekomendasi kapasitas terjamin. |

**Sensitivity check — 1.000 penonton aktif per match:** delivery menjadi ~27 juta/bulan dan payload ~27 GB/bulan. Dengan asumsi sama, RTDB kira-kira **US$17/bulan** setelah 10 GB gratis; Firestore kira-kira **US$7,65/bulan** setelah kuota read harian. Custom SSE mungkin masih tampak murah pada compute, tetapi biaya dan kompleksitas broker, connection capacity, database, observability, serta HA mulai dominan. Angka Firebase bergantung lokasi dan payload; gunakan kalkulator provider sebelum keputusan produksi.

Sumber harga dicek 24 Agustus 2026: [Firebase RTDB billing](https://firebase.google.com/docs/database/usage/billing), [Firebase pricing / FCM](https://firebase.google.com/pricing), [Firestore Standard pricing](https://cloud.google.com/firestore/pricing), [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), dan [contoh harga VM 2 GiB](https://www.digitalocean.com/pricing/droplets). Firebase RTDB mengelola fan-out dan Firestore menagih listener ketika dokumen ditambah/diupdate; custom SSE perlu diukur lagi setelah broker produksi dipilih.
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

## Realtime benchmark: many simultaneous viewers

The runner opens real match-detail pages in Chrome/Edge using an isolated temporary profile, then generates vendor events automatically. A browser reports only after its FE listener receives an event, so latency means **event creation to browser receipt**, not merely endpoint response time.

```bash
# All paths: default 3 viewers per path (9 tabs) and 5 events
pnpm benchmark

# One path only
pnpm benchmark:rtdb
pnpm benchmark:firestore
pnpm benchmark:sse

# Recommended developer-laptop load: 10 viewers per path (30 tabs), 10 events
pnpm exec node scripts/benchmark.mjs --viewers=10 --events=10
```

The runner starts Next.js when `http://localhost:3000` is not already running, opens the tabs, waits for listeners, sends webhooks with a unique `matchId`, and saves raw JSON to `benchmark-results/` (Git-ignored). `--viewers` is limited to 1–20 per path to keep a desktop responsive. Use a separate load-test and staging environment for true capacity testing; this browser-tab test verifies FE experience, fan-out, and delivery rate.

### Latest POC benchmark result

Run on **24 August 2026, 10:02:24 WIB (UTC+7)** at `localhost`, with one Next.js process, an isolated Chrome profile, 3 viewers per path (9 tabs), and 5 webhook events. The configured Firebase services and POC database were used. These are not an SLA and do not represent cross-region user latency or multi-instance Cloudflare behavior.

| Path | Delivery | Latency min / p50 / p95 / max | Notes |
| --- | ---: | ---: | --- |
| Firebase RTDB | 15/15 (100%) | 992 / 1,134 / 3,682 / 3,682 ms | Every RTDB browser listener received every event. |
| Cloud Firestore | 15/15 (100%) | 931 / 1,108 / 3,691 / 3,691 ms | Every Firestore browser listener received every event. |
| Custom DB + SSE | 15/15 (100%) | 646 / 685 / 2,962 / 2,962 ms | SSE was published immediately after canonical persistence. |
| POC webhook response | 5 events | p50 1,233 ms; p95/max 3,778 ms | The webhook still waits for both Firebase projections; this is **not** SSE latency. |

In the POC, the canonical event is persisted first. SSE is then published, while RTDB and Firestore writes run in parallel. This removes the former serial-write bias from delivery comparison. The faster SSE result here only means it had a shorter path on this laptop and network; it does not prove SSE is always faster in production.

## Realtime cost estimate: 10 matches/day

**Cost-model assumptions (incremental realtime only):** 10 matches/day × 90 events/match × 30 days = **27,000 events/month** (328,500/year). Assume 100 active viewers for every match and a 1 KiB average event payload: approximately **2.7 million deliveries/month** (32.85 million/year), or approximately **2.7 GB payload/month**. The model intentionally excludes initial snapshots, reconnects, heartbeats, observability, tax, and canonical-database cost, which the POC architecture still needs.

| Path | Estimated 1 month | Estimated 1 year | Calculation basis and boundary |
| --- | ---: | ---: | --- |
| Firebase RTDB + FCM | **~US$0** | **~US$0** | ~2.7 GB of downloads is inside the 10 GB/month allowance; stored events are far below 1 GB. Beyond allowance, RTDB is US$1/GB downloaded and US$5/GB-month stored. FCM has no direct charge. |
| Cloud Firestore + FCM | **~US$0.36** | **~US$4.32** | 2.7 million document-read deliveries/month. After 50K free reads/day (1.5M/month), ~1.2M reads are billed × US$0.03/100K. 900 writes/day remains below the 20K/day allowance and 2.7 GB egress remains below 10 GiB/month. FCM has no direct charge. |
| Custom DB + SSE on Cloudflare Workers | **from ~US$5 + database/broker** | **from ~US$60 + database/broker** | Workers Paid has a US$5/month minimum and included request/CPU use. The canonical database and a multi-instance broker, if required, are separate costs. This is suitable when the database already exists, not an all-in estimate. |
| Custom DB + SSE on one small VM | **~US$12+** | **~US$144+** | Example baseline: a 1 vCPU / 2 GiB VM. It excludes HA, managed backups, monitoring, and a broker; it is not a guaranteed capacity recommendation. |

**Sensitivity check — 1,000 active viewers per match:** deliveries become ~27 million/month and payload ~27 GB/month. With the same assumptions, RTDB is roughly **US$17/month** after the 10 GB allowance, while Firestore is roughly **US$7.65/month** after the daily read allowance. Custom SSE may still look inexpensive for compute, but broker, connection capacity, database, observability, and HA cost/complexity start to dominate. Firebase pricing varies by location and payload: use each provider calculator before making a production decision.

Pricing checked on 24 August 2026: [Firebase RTDB billing](https://firebase.google.com/docs/database/usage/billing), [Firebase pricing / FCM](https://firebase.google.com/pricing), [Firestore Standard pricing](https://cloud.google.com/firestore/pricing), [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), and [a 2 GiB VM price example](https://www.digitalocean.com/pricing/droplets). Firebase RTDB manages fan-out, Firestore charges listeners when documents are added or updated, and Custom SSE should be measured again after selecting a production broker.
## What this POC answers

- Do RTDB, Firestore, and SSE provide correct live updates while a detail page is open?
- Does history still appear when a user opens an SSE page late?
- Can one vendor event be persisted and then delivered through the selected realtime path?
- How is FCM kept separate from the active-app realtime connection?

This POC does not yet measure production cost, maximum connections, vendor webhook retries, user authentication, observability, or real push notifications.