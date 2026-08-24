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

### Rekomendasi: Current DB canonical + Firebase RTDB sebagai live projection

Untuk memanfaatkan kuota RTDB secara efisien tanpa menjadikannya penyimpanan utama, gunakan current database sebagai **single source of truth**. RTDB hanya menyimpan projection live berumur pendek untuk pertandingan yang sedang atau baru selesai.

```mermaid
sequenceDiagram
    participant V as Vendor
    participant BE as BE
    participant FCM as FCM (for push notification)
    box Database lane
        participant DB as Current DB (canonical)
        participant RTDB as Firebase RTDB (live projection)
    end
    participant FE as FE

    FE->>BE: Get match snapshot and history
    BE->>DB: Read canonical state and event history
    DB-->>BE: Match state and history
    BE-->>FE: Render initial match page
    FE->>RTDB: Subscribe while page is open and match is live

    V->>BE: Vendor webhook: score event
    BE->>BE: Validate, normalize, and deduplicate
    BE->>DB: Persist canonical event and latest score
    BE->>RTDB: Append live event and update summary
    BE->>FCM: Send only when notification policy matches
    RTDB-->>FE: Push future live update
    FCM-->>FE: Background push notification

    V->>BE: Vendor webhook: match ended
    BE->>DB: Persist final event and status = ended
    BE->>RTDB: Write final projection and status = ended
    RTDB-->>FE: Push final state
    FE->>RTDB: Unsubscribe / close listener
    BE->>RTDB: Delete projection after retention (for example, 24 hours)
    Note over BE,RTDB: Cron cleanup is a safety net for expired projections
```

Prinsip implementasi:

- **History selalu dari BE/current DB.** Pengguna yang membuka halaman terlambat tetap memperoleh snapshot dan seluruh history yang benar.
- **RTDB hanya mengirim update baru.** FE tidak push data; FE subscribe dan RTDB mendorong event terbaru ke browser yang sedang membuka match.
- **Current DB tetap satu-satunya source of truth.** Jika projection RTDB hilang atau write-nya terlambat, BE dapat membuat ulang dari data canonical.
- **Jangan hapus saat match baru berakhir.** Simpan final projection dalam masa retensi pendek, misalnya 24 jam, agar halaman pertandingan yang baru selesai tetap dapat dibuka. Setelah itu BE menghapusnya; cron menangani data yang tertinggal.
- **Tidak perlu SSE broker untuk fan-out ke FE.** Firebase yang menyebarkan event RTDB ke listener, termasuk ketika BE berjalan di beberapa instance. BE tetap perlu retry/reconciliation jika write current DB sukses tetapi write RTDB gagal.

Diagram pembanding lengkap untuk RTDB, Firestore, dan SSE tetap tersedia di [Realtime architecture swimlanes](docs/architecture/realtime-swimlanes.md). Lane-nya adalah `Vendor`, `BE`, `FCM (for push notification)`, `Database`, dan `FE`.

Alur bersama pada POC:

```text
Vendor -> GET /webhook/:matchId -> Backend
Backend -> persist score event ke custom database
Backend -> sendMockFcm() -> FCM mock
Backend -> RTDB / Firestore / SSE untuk perbandingan POC
FE -> membaca snapshot atau history -> berlangganan realtime ketika detail terbuka
```

Pada produksi, `Backend -> RTDB / Firestore / SSE` diganti dengan satu jalur yang dipilih. FCM tetap dipanggil dari backend setelah event penting tersimpan, bukan dari FE.

Bus SSE POC hanya mengenal koneksi pada backend instance yang sama. Saat scale-out, publish event ke broker bersama agar semua instance dapat meneruskan event ke koneksi SSE miliknya.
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

Dilakukan **24 Agustus 2026, 10:02:24 WIB** di `localhost`, menggunakan satu proses Next.js, profile Chrome terisolasi, 3 penonton per jalur (9 tab), dan 5 webhook event. Firebase dan database POC yang dikonfigurasi benar-benar dipakai. Angka ini bukan SLA dan tidak mewakili latency pengguna lintas negara atau perilaku multi-instance backend.

| Jalur | Delivery | Latency min / p50 / p95 / max | Catatan |
| --- | ---: | ---: | --- |
| Firebase RTDB | 15/15 (100%) | 992 / 1.134 / 3.682 / 3.682 ms | Listener RTDB di browser menerima seluruh event. |
| Cloud Firestore | 15/15 (100%) | 931 / 1.108 / 3.691 / 3.691 ms | Listener Firestore di browser menerima seluruh event. |
| Custom DB + SSE | 15/15 (100%) | 646 / 685 / 2.962 / 2.962 ms | SSE dipublish tepat setelah event canonical tersimpan. |
| Respons webhook POC | 5 event | p50 1.233 ms; p95/max 3.778 ms | Webhook tetap menunggu dua projection Firebase selesai; ini **bukan** latency SSE. |

Pada POC, canonical event disimpan dahulu. SSE kemudian dipublish, sedangkan write RTDB dan Firestore berjalan paralel. Karena itu perbandingan delivery tidak lagi dibias-kan oleh urutan write serial. Hasil SSE yang lebih cepat di sini hanya berarti jalurnya lebih pendek pada laptop dan network benchmark ini; jangan menyimpulkan SSE akan selalu lebih cepat di produksi.

## Estimasi biaya realtime: 10 vs 100 match/hari

Firebase terlihat murah hanya bila melihat **biaya realtime incremental**. Pada arsitektur POC ini, **semua jalur tetap memakai backend/VM dan database canonical yang sama**: menerima webhook vendor, validasi, menyimpan event canonical, dan memanggil FCM. Karena itu biaya shared tersebut harus ditambahkan ke RTDB, Firestore, maupun SSE.

**Asumsi bersama:** 90 event/match, 100 penonton aktif untuk tiap match, payload event rata-rata 1 KiB, 30 hari/bulan, dan data projection realtime disimpan maksimal 24 jam. FCM tidak berbiaya langsung. Tabel ini mengasumsikan match tersebar sepanjang hari; ini **bukan** asumsi 100 match berjalan bersamaan.

| Beban | 10 match/hari | 100 match/hari |
| --- | ---: | ---: |
| Event/hari | 900 | 9.000 |
| Event/bulan | 27.000 | 270.000 |
| Realtime delivery/bulan | 2,7 juta | 27 juta |
| Payload delivery/bulan | ~2,7 GB | ~27 GB |

### Sensitivitas viewer per match

Semua angka berikut memakai 90 event/match, payload 1 KiB, dan 30 hari/bulan. Biaya RTDB dan Firestore adalah **tambahan di atas VM shared**. Biaya Firestore hanya menghitung document read; egress setelah 10 GiB/bulan belum dimasukkan karena tergantung region.

**10 match/hari**

| Viewer aktif/match | Delivery/bulan | Payload RTDB/bulan | Tambahan RTDB/bulan | Firestore read/bulan | Tambahan Firestore/bulan |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 2,7 juta | 2,7 GB | ~US$0 | 2,7 juta | ~US$0,36 |
| 500 | 13,5 juta | 13,5 GB | ~US$3,50 | 13,5 juta | ~US$3,60 + egress |
| 1.000 | 27 juta | 27 GB | ~US$17 | 27 juta | ~US$7,65 + egress |
| 5.000 | 135 juta | 135 GB | ~US$125 | 135 juta | ~US$40,05 + egress |

**100 match/hari**

| Viewer aktif/match | Delivery/bulan | Payload RTDB/bulan | Tambahan RTDB/bulan | Firestore read/bulan | Tambahan Firestore/bulan |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 27 juta | 27 GB | ~US$17 | 27 juta | ~US$7,65 + egress |
| 500 | 135 juta | 135 GB | ~US$125 | 135 juta | ~US$40,05 + egress |
| 1.000 | 270 juta | 270 GB | ~US$260 | 270 juta | ~US$80,55 + egress |
| 5.000 | 1,35 miliar | 1,35 TB | ~US$1.340 | 1,35 miliar | ~US$404,55 + egress |

Untuk Custom DB + SSE, angka utama adalah koneksi **simultan**, bukan total delivery bulanan. Contoh: 1.000 viewer/match × 10 match live bersamaan = 10.000 koneksi SSE. Firebase mengelola fan-out ini; SSE memerlukan load test untuk menentukan jumlah BE instance, broker, dan load balancer.

### Biaya total kasar: VM yang sama untuk semua jalur

| Jalur | 10 match/hari — 1 bulan / 1 tahun / 5 tahun | 100 match/hari — 1 bulan / 1 tahun / 5 tahun | Penjelasan |
| --- | ---: | ---: | --- |
| Shared backend VM + canonical DB | **~US$12+ / ~US$144+ / ~US$720+** | **~US$12+ / ~US$144+ / ~US$720+** | Baseline 1 vCPU / 2 GiB self-managed. Dipakai oleh semua jalur; bukan estimasi kapasitas terjamin. |
| Firebase RTDB + FCM | **~US$12+ / ~US$144+ / ~US$720+** | **~US$29+ / ~US$348+ / ~US$1.740+** | Tambahan RTDB: ~US$0 untuk 2,7 GB; ~US$17 untuk 27 GB setelah 10 GB/bulan gratis. FCM ~US$0. |
| Cloud Firestore + FCM | **~US$12,36+ / ~US$148,32+ / ~US$741,60+** | **~US$19,65+ + egress / ~US$235,80+ + egress / ~US$1.179+ + egress** | Tambahan Firestore read: ~US$0,36 untuk 2,7 juta delivery; ~US$7,65 untuk 27 juta. Pada 27 GB, network egress melewati 10 GiB gratis dan tarifnya bergantung lokasi. FCM ~US$0. |
| Custom DB + SSE | **~US$12+ / ~US$144+ / ~US$720+** | **mulai ~US$12+ / ~US$144+ / ~US$720+, perlu capacity test** | Single backend tidak menambah layanan realtime. Saat scale-out, tambahkan broker bersama dan instance BE; biaya tergantung Redis/NATS/managed realtime provider serta jumlah koneksi simultan. |

Proyeksi 5 tahun memakai tarif dan volume yang sama setiap bulan selama 60 bulan. Ini bukan TCO production: belum memasukkan pertumbuhan user, perubahan harga provider, penggantian VM, backup, disaster recovery, observability, pajak, maupun biaya broker/instance tambahan ketika SSE scale-out.

### Kenapa Firebase bisa lebih murah pada tabel sebelumnya?

RTDB dan Firestore mengelola koneksi listener serta fan-out ke penonton. Jadi VM kita tidak perlu menahan ribuan koneksi SSE atau menjalankan broker. Namun VM tetap ada untuk webhook dan database canonical. Dengan traffic kecil, kuota Firebase membuat biaya **tambahan** sangat rendah; itu bukan berarti total infrastrukturnya gratis.

Pada 100 match/hari, RTDB dikenakan berdasarkan data yang di-download, sedangkan Firestore listener menagih read saat dokumen ditambahkan atau diperbarui. Hasil murah/mahal dapat berubah bila payload lebih besar, banyak reconnect/snapshot, region berbeda, atau event tidak dibersihkan dari projection.

**Penting tentang concurrency:** 100 match/hari tidak sama dengan 100 match bersamaan. Bila 100 match benar-benar live bersamaan dengan 100 penonton/match, Custom DB + SSE perlu menangani sekitar **10.000 koneksi SSE aktif**. Jangan menganggap VM US$12 cukup; lakukan load test dan budget-kan load balancer, beberapa backend instance, shared broker, database connection pool, monitoring, dan HA. Firebase tetap perlu backend webhook, tetapi fan-out listener tidak membebani VM tersebut.

Sumber harga dicek 24 Agustus 2026: [Firebase RTDB billing](https://firebase.google.com/docs/database/usage/billing), [Firebase pricing / FCM](https://firebase.google.com/pricing), [Firestore Standard pricing](https://cloud.google.com/firestore/pricing), dan [contoh harga VM 2 GiB](https://www.digitalocean.com/pricing/droplets). Harga Firebase berbeda per region; biaya Firestore di atas tidak memasukkan egress yang melewati kuota gratis.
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

### Recommendation: canonical current DB + Firebase RTDB as a live projection

To use the RTDB allowance efficiently without making RTDB primary storage, keep the current database as the **single source of truth**. RTDB stores only a short-lived live projection for matches that are live or have just ended.

```mermaid
sequenceDiagram
    participant V as Vendor
    participant BE as BE
    participant FCM as FCM (for push notification)
    box Database lane
        participant DB as Current DB (canonical)
        participant RTDB as Firebase RTDB (live projection)
    end
    participant FE as FE

    FE->>BE: Get match snapshot and history
    BE->>DB: Read canonical state and event history
    DB-->>BE: Match state and history
    BE-->>FE: Render initial match page
    FE->>RTDB: Subscribe while page is open and match is live

    V->>BE: Vendor webhook: score event
    BE->>BE: Validate, normalize, and deduplicate
    BE->>DB: Persist canonical event and latest score
    BE->>RTDB: Append live event and update summary
    BE->>FCM: Send only when notification policy matches
    RTDB-->>FE: Push future live update
    FCM-->>FE: Background push notification

    V->>BE: Vendor webhook: match ended
    BE->>DB: Persist final event and status = ended
    BE->>RTDB: Write final projection and status = ended
    RTDB-->>FE: Push final state
    FE->>RTDB: Unsubscribe / close listener
    BE->>RTDB: Delete projection after retention (for example, 24 hours)
    Note over BE,RTDB: Cron cleanup is a safety net for expired projections
```

Implementation principles:

- **History always comes from BE/current DB.** A user who opens a page late still receives the correct snapshot and complete history.
- **RTDB sends only new updates.** FE does not push data; it subscribes and RTDB pushes future events to browsers viewing the match.
- **The current DB remains the sole source of truth.** If an RTDB projection is lost or delayed, the BE can rebuild it from canonical data.
- **Do not delete immediately at match end.** Retain the final projection briefly, for example 24 hours, so a just-finished match can still be opened. The BE deletes it later; a cron job catches any expired leftovers.
- **No SSE broker is needed for FE fan-out.** Firebase distributes RTDB events to listeners even when the BE has multiple instances. The BE still needs retry/reconciliation if the canonical DB commit succeeds but the RTDB write fails.

The full comparison swimlanes for RTDB, Firestore, and SSE remain available in [Realtime architecture swimlanes](docs/architecture/realtime-swimlanes.md). They use the `Vendor`, `BE`, `FCM (for push notification)`, `Database`, and `FE` lanes.

The shared POC flow is:

```text
Vendor -> GET /webhook/:matchId -> Backend
Backend -> persist score event to the custom database
Backend -> sendMockFcm() -> FCM mock
Backend -> RTDB / Firestore / SSE for the POC comparison
FE -> read a snapshot or history -> subscribe while the detail page is open
```

In production, replace `Backend -> RTDB / Firestore / SSE` with the one selected path. FCM remains a backend call after an important event is persisted, never a call from FE.

The POC SSE bus only knows connections in the same backend instance. At scale, publish to a shared broker so every instance can fan out the event to its own SSE connections.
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

Run on **24 August 2026, 10:02:24 WIB (UTC+7)** at `localhost`, with one Next.js process, an isolated Chrome profile, 3 viewers per path (9 tabs), and 5 webhook events. The configured Firebase services and POC database were used. These are not an SLA and do not represent cross-region user latency or multi-instance backend behavior.

| Path | Delivery | Latency min / p50 / p95 / max | Notes |
| --- | ---: | ---: | --- |
| Firebase RTDB | 15/15 (100%) | 992 / 1,134 / 3,682 / 3,682 ms | Every RTDB browser listener received every event. |
| Cloud Firestore | 15/15 (100%) | 931 / 1,108 / 3,691 / 3,691 ms | Every Firestore browser listener received every event. |
| Custom DB + SSE | 15/15 (100%) | 646 / 685 / 2,962 / 2,962 ms | SSE was published immediately after canonical persistence. |
| POC webhook response | 5 events | p50 1,233 ms; p95/max 3,778 ms | The webhook still waits for both Firebase projections; this is **not** SSE latency. |

In the POC, the canonical event is persisted first. SSE is then published, while RTDB and Firestore writes run in parallel. This removes the former serial-write bias from delivery comparison. The faster SSE result here only means it had a shorter path on this laptop and network; it does not prove SSE is always faster in production.

## Realtime cost estimate: 10 vs 100 matches/day

Firebase only looked cheaper when the previous table showed **incremental realtime cost**. In this POC architecture, **every path still uses the same backend/VM and canonical database** to receive vendor webhooks, validate them, persist canonical events, and call FCM. That shared cost must therefore be added to RTDB, Firestore, and SSE alike.

**Shared assumptions:** 90 events/match, 100 active viewers per match, 1 KiB average event payload, 30 days/month, and realtime projection data retained for at most 24 hours. FCM has no direct cost. The table assumes matches are spread across the day; it does **not** assume 100 matches are live concurrently.

| Workload | 10 matches/day | 100 matches/day |
| --- | ---: | ---: |
| Events/day | 900 | 9,000 |
| Events/month | 27,000 | 270,000 |
| Realtime deliveries/month | 2.7 million | 27 million |
| Delivery payload/month | ~2.7 GB | ~27 GB |

### Viewer-per-match sensitivity

Every number below uses 90 events/match, a 1 KiB payload, and 30 days/month. RTDB and Firestore are **incremental costs above the shared VM**. Firestore figures cover document reads only; egress beyond 10 GiB/month is not included because it varies by region.

**10 matches/day**

| Active viewers/match | Deliveries/month | RTDB payload/month | RTDB increment/month | Firestore reads/month | Firestore increment/month |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 2.7 million | 2.7 GB | ~US$0 | 2.7 million | ~US$0.36 |
| 500 | 13.5 million | 13.5 GB | ~US$3.50 | 13.5 million | ~US$3.60 + egress |
| 1,000 | 27 million | 27 GB | ~US$17 | 27 million | ~US$7.65 + egress |
| 5,000 | 135 million | 135 GB | ~US$125 | 135 million | ~US$40.05 + egress |

**100 matches/day**

| Active viewers/match | Deliveries/month | RTDB payload/month | RTDB increment/month | Firestore reads/month | Firestore increment/month |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 27 million | 27 GB | ~US$17 | 27 million | ~US$7.65 + egress |
| 500 | 135 million | 135 GB | ~US$125 | 135 million | ~US$40.05 + egress |
| 1,000 | 270 million | 270 GB | ~US$260 | 270 million | ~US$80.55 + egress |
| 5,000 | 1.35 billion | 1.35 TB | ~US$1,340 | 1.35 billion | ~US$404.55 + egress |

For Custom DB + SSE, the key number is **simultaneous** connections, not monthly deliveries. For example, 1,000 viewers/match × 10 concurrently live matches means 10,000 SSE connections. Firebase manages this fan-out; SSE needs load testing to determine backend-instance, broker, and load-balancer capacity.

### Rough total cost: the same VM for every path

| Path | 10 matches/day — 1 month / 1 year / 5 years | 100 matches/day — 1 month / 1 year / 5 years | Explanation |
| --- | ---: | ---: | --- |
| Shared backend VM + canonical DB | **~US$12+ / ~US$144+ / ~US$720+** | **~US$12+ / ~US$144+ / ~US$720+** | A 1 vCPU / 2 GiB self-managed baseline. It applies to every path and is not a guaranteed capacity estimate. |
| Firebase RTDB + FCM | **~US$12+ / ~US$144+ / ~US$720+** | **~US$29+ / ~US$348+ / ~US$1.740+** | RTDB increment: ~US$0 for 2.7 GB; ~US$17 for 27 GB after the 10 GB/month allowance. FCM is ~US$0. |
| Cloud Firestore + FCM | **~US$12.36+ / ~US$148.32+ / ~US$741.60+** | **~US$19.65+ + egress / ~US$235.80+ + egress / ~US$1,179+ + egress** | Firestore read increment: ~US$0.36 for 2.7M deliveries and ~US$7.65 for 27M. At 27 GB, network egress exceeds the 10 GiB allowance and its price depends on location. FCM is ~US$0. |
| Custom DB + SSE | **~US$12+ / ~US$144+ / ~US$720+** | **from ~US$12+ / ~US$144+ / ~US$720+, capacity test required** | A single backend adds no separate realtime service. Scale-out requires a shared broker and more BE instances; cost depends on Redis/NATS/a managed realtime provider and concurrent connections. |

The five-year projection holds the same monthly price and volume for 60 months. It is not production TCO: it excludes user growth, provider-price changes, VM replacement, backup, disaster recovery, observability, tax, and broker/extra-instance costs when SSE scales out.

### Why could Firebase look cheaper in the earlier table?

RTDB and Firestore manage viewer listener connections and fan-out. Our VM therefore does not need to hold thousands of SSE connections or run the broker. The VM still exists for webhooks and canonical storage. At small traffic levels Firebase allowances make the **additional** cost low; they do not make the total infrastructure free.

At 100 matches/day, RTDB bills downloaded data while Firestore listeners bill reads when documents are added or updated. The outcome can reverse with larger payloads, frequent reconnects/snapshots, another region, or projections that are never cleaned up.

**Concurrency matters:** 100 matches/day is not 100 simultaneous matches. If 100 matches are truly live at once with 100 viewers each, Custom DB + SSE must support roughly **10,000 active SSE connections**. A US$12 VM must not be assumed sufficient: load-test and budget for a load balancer, multiple backend instances, a shared broker, database connection pooling, monitoring, and HA. Firebase still needs the webhook backend, but its listener fan-out does not load that VM.

Pricing checked on 24 August 2026: [Firebase RTDB billing](https://firebase.google.com/docs/database/usage/billing), [Firebase pricing / FCM](https://firebase.google.com/pricing), [Firestore Standard pricing](https://cloud.google.com/firestore/pricing), and [a 2 GiB VM price example](https://www.digitalocean.com/pricing/droplets). Firebase pricing varies by region; the Firestore figures above exclude egress beyond the free allowance.
## What this POC answers

- Do RTDB, Firestore, and SSE provide correct live updates while a detail page is open?
- Does history still appear when a user opens an SSE page late?
- Can one vendor event be persisted and then delivered through the selected realtime path?
- How is FCM kept separate from the active-app realtime connection?

This POC does not yet measure production cost, maximum connections, vendor webhook retries, user authentication, observability, or real push notifications.
