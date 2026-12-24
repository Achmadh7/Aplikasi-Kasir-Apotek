# Architecture documentation: Apotek Lestari

Version: 1.3.0
Last updated: 2026-12-24
Architecture: Offline-first Android app paired with a shared-workspace React PWA

## Contents

- [System overview](#system-overview)
- [Architecture principles](#architecture-principles)
- [Technology stack](#technology-stack)
- [Project structure](#project-structure)
- [Data architecture](#data-architecture)
- [Application layers](#application-layers)
- [Business logic and data flows](#business-logic-and-data-flows)
- [Synchronization strategy and security](#synchronization-strategy-and-security)
- [Build and deployment](#build-and-deployment)

## System overview

Apotek Lestari is a pharmacy management system built across two clients that share the same Firebase project (`apotek-bdf28`):

```
Local Storage (Room SQLite / IndexedDB)
        |
   Working Copy on Device
        |
Cloud Firestore (apotek-bdf28)
```

Android stores records locally in Room/SQLite and can run offline without `google-services.json`. The Web app caches data in IndexedDB (`idb.ts`) for responsive rendering and authenticates through Google Sign-In to synchronize the shared pharmacy workspace hosted at `https://apoteklestari.web.id/`. In production, both clients run directly on Firebase Spark plan (`$0`) using Firebase Authentication, Cloud Firestore, `firestore.rules`, and Firebase Hosting without requiring a custom server. An optional Go REST companion (`backend-go/`) stays in the repository for local testing or future external integrations when `VITE_API_BASE_URL` is configured.

### Android application (`kotlin-app/`)

Native Kotlin and Jetpack Compose client with a single-activity layout and bottom navigation bar across Beranda, Kasir, Stok, Keuangan, and Lainnya. It supports Indonesian/English switching, light/dark themes, ESC/POS Bluetooth thermal receipt printing, SAF JSON backups, WorkManager periodic sync/backup, and static `Outfit`, `Inter`, and `IBM Plex Mono` typography in `Theme.kt`.

### Web application (`web-app/`)

React 18 and TypeScript PWA built with Vite and Tailwind CSS. It replaces router dependencies with state-driven lazy screen loading in `App.tsx`, pairs a desktop sticky Liquid Glass sidebar with a mobile sticky top bar and floating bottom dock (`Beranda`, `Kasir`, `Stok`, `Lainnya`), uses the light-only Emerald Jade theme (COUI cards and grouped lists combined with UiUi translucent chrome), renders CSS 3D layered pharmacy cross animations on `WelcomePortal.tsx`, displays a live WIB clock in both `WelcomePortal.tsx` and `BerandaScreen.tsx`, and formats 58mm/80mm thermal receipts through `@media print` rules on `#printable-receipt`.

## Architecture principles

All core rules (stock non-negativity, price/HPP snapshots, closed-month locks, soft-delete tombstones, and formula-safe Excel exports) live in shared pure logic modules (`Repository.kt` and `SyncLogic.kt` on Android; `syncMerge.ts`, `types.ts`, `excel.ts`, `backup.ts`, and `firestore.rules` on Web). Database mutations run atomically in Room transactions on Android or Firestore transactions/batches on Web, with `DatabaseProvider` writing pre-migration SQLite snapshots to `filesDir/db-snapshots/` before schema upgrades.

## Technology stack

### Android platform (`kotlin-app`)

| Component | Technology | Version |
| :--- | :--- | :--- |
| Language | Kotlin | 2.4.21 |
| Annotation processing | KSP | 2.3.14 |
| UI framework | Jetpack Compose BOM | 2026.09.00 |
| Design library | Material 3 | 1.5.0-rc01 |
| Local database | Room (SQLite) | 2.8.5 |
| Android Gradle Plugin | `com.android.application` | 9.5.3 |
| Navigation | Navigation Compose | 2.10.2 |
| Background jobs | WorkManager | 2.12.0 |
| Firebase | Firebase BOM | 35.2.0 |
| Google Sign-In | Credentials + GoogleId | 1.5.0 / 1.2.1 |
| Excel I/O | Apache POI (`poi-ooxml`) | 5.5.1 |
| Startup profile | Baseline Profile + ProfileInstaller | 1.5.0 / 1.4.1 |

Android SDK targets: `minSdk = 26`, `targetSdk = 36`, `compileSdk = 37`, running on Java 17 (`versionCode = 4`, `versionName = "1.3.0"`). Typography uses static `Outfit`, `Inter`, and `IBM Plex Mono` font files under `res/font/`.

### Web platform (`web-app`)

| Component | Technology | Version |
| :--- | :--- | :--- |
| Framework | React | 18.3.1 |
| Language | TypeScript | 5.6.3 |
| Build tool | Vite | 5.4.11 |
| Styling | Tailwind CSS | 3.4.15 |
| Local storage | IndexedDB | Native (`idb.ts`) |
| Cloud client | Firebase JS SDK | 11.0.2 |
| Icons | Lucide React | 0.460.0 |
| Excel I/O | `xlsx-js-style` | 1.2.0 |

Web typography loads `Outfit` (600, 700, 800), `Inter` (400 to 800), and `IBM Plex Mono` (500, 600) in `index.html`, with `Courier New` monospace reserved for thermal print output.

## Project structure

### Android source tree

```text
kotlin-app/
├── build.gradle.kts
├── baseline-profile/
└── app/
    ├── build.gradle.kts
    └── src/main/java/id/apotek/lestari/
        ├── MainActivity.kt
        ├── data/
        │   ├── Models.kt
        │   ├── Repository.kt
        │   ├── ExcelHelper.kt
        │   ├── BackupHelper.kt
        │   ├── AutoBackup.kt
        │   ├── SyncLogic.kt
        │   ├── TutupBukuLogic.kt
        │   ├── OnlineSync.kt
        │   └── local/
        │       ├── AppDatabase.kt
        │       ├── Entities.kt
        │       ├── DAOs.kt
        │       ├── Migrations.kt
        │       └── DatabaseProvider.kt
        └── ui/
            ├── theme/Theme.kt
            ├── screens/
            │   ├── Screens.kt
            │   ├── BerandaScreen.kt
            │   ├── KasirScreen.kt
            │   ├── StokScreen.kt
            │   ├── KeuanganScreen.kt
            │   ├── LabaScreen.kt
            │   ├── PbfScreen.kt
            │   ├── PemasokScreen.kt
            │   ├── PengingatScreen.kt
            │   ├── RiwayatScreen.kt
            │   ├── BackupScreen.kt
            │   └── TutupBukuScreen.kt
            ├── BluetoothPrinter.kt
            ├── ReceiptShare.kt
            └── LogoData.kt
```

### Web source tree

```text
web-app/
├── index.html
├── firebase.json
├── firestore.rules
├── tailwind.config.js
├── package.json
├── tests/
│   ├── wave1.test.mjs
│   └── wave2.test.mjs
└── src/
    ├── App.tsx
    ├── store.tsx
    ├── types.ts
    ├── idb.ts
    ├── syncMerge.ts
    ├── firebase.ts
    ├── backup.ts
    ├── excel.ts
    ├── kasirDrafts.ts
    ├── main.tsx
    ├── index.css
    ├── backendApi.ts
    └── components/
        ├── WelcomePortal.tsx
        ├── CouiPrimitives.tsx
        ├── ScreenShared.tsx
        ├── Feedback.tsx
        ├── ProgressiveList.tsx
        ├── AnimatedNumber.tsx
        ├── Skeleton.tsx
        ├── BerandaScreen.tsx
        ├── KasirScreen.tsx
        ├── StokScreen.tsx
        ├── KeuanganScreen.tsx
        ├── LabaScreen.tsx
        ├── PbfScreen.tsx
        ├── PengingatScreen.tsx
        ├── RiwayatScreen.tsx
        ├── BackupAndTutupBukuScreen.tsx
        └── AuthorityScreen.tsx
```

### Optional Go API companion (`backend-go/`)

```text
backend-go/
├── go.mod
├── Dockerfile
├── cmd/server/
│   ├── main.go
│   └── main_test.go
└── internal/
    ├── auth/middleware.go
    ├── store/
    │   ├── types.go
    │   └── firestore.go
    └── api/
        ├── handlers.go
        └── handlers_test.go
```

## Data architecture

### Database schema (Room v18 and synced entities)

```text
medicines                    sales
├─ id (PK)                  ├─ id (PK)
├─ name                     ├─ invoiceNumber (indexed)
├─ category                 ├─ timestamp
├─ unit                     ├─ total
├─ buyPrice                 ├─ paymentMethod
├─ sellPrice                ├─ paidAmount
├─ wholeSalePrice           ├─ changeAmount
├─ stock                    └─ remoteId, updatedAt, kotor, terhapus
├─ expiryDate
├─ barcode (unique)                     |
└─ remoteId, updatedAt...               +---- sale_items
                                        |     ├─ id (PK)
purchases                               |     ├─ saleId (FK -> sales)
├─ id (PK)                              |     ├─ name, category, unit (snapshots)
├─ supplierName                         |     ├─ quantity, sellPrice, buyPrice (snapshots)
├─ invoiceNumber                        |     ├─ priceType (ECER/GROSIR)
├─ timestamp                            |     ├─ subtotal
├─ total                                |     └─ remoteId, updatedAt...
├─ ppn                                  |
├─ paymentType                          +---- cash_entries
├─ dueDate                                    ├─ id (PK)
├─ isPaid                                     ├─ timestamp
└─ remoteId, updatedAt...                     ├─ type (IN/OUT)
        |                                     ├─ amount
        +---- purchase_items                  ├─ source (sale/manual)
              ├─ id (PK)                      ├─ description
              ├─ purchaseId (FK)              ├─ saleId (FK -> sales, nullable)
              ├─ medicineName                 └─ remoteId, updatedAt...
              ├─ quantity
              ├─ unit
              ├─ buyPrice
              ├─ subtotal
              └─ remoteId, updatedAt...

suppliers                    tutup_buku
├─ id (PK)                  ├─ id (PK)
├─ name                     ├─ bulan (yyyy-MM, unique)
├─ contact                  └─ ditutupPada (timestamp)
└─ remoteId, updatedAt...
```

### Table summaries

- `medicines` (`web_obat`): Stores `name`, `category`, `unit`, `buyPrice`, `sellPrice`, `wholeSalePrice`, `stock`, `expiryDate` (`yyyy-MM-dd`), `barcode`, and sync metadata. Stock classification thresholds (`types.ts` / `Theme.kt`): `0` = Habis, `1..9` = Rendah, `10..15` = Sedang, `>= 16` = Aman.
- `sales` (`web_penjualan`) and `sale_items` (`web_penjualan_item`): Store header totals, payment method (`Tunai` / `QRIS` / `Transfer` on Web; `CASH` / `QRIS` / `TRANSFER` on Android), invoice numbers (`INV - dd/MM/yy`), and line-item snapshots of `buyPrice` and `sellPrice` so later catalog price edits do not alter historical HPP or gross margin.
- `cash_entries` (`web_kas`): Tracks `in` and `out` entries labeled as `sale` or `manual`. Total cash equals `sum(in) - sum(out)`; daily cash resets display at `00:00 WIB`.
- `purchases` (`web_pbf`), `purchase_items` (`web_pbf_item`), and `suppliers` (`web_pemasok`): Record supplier invoices (`CASH` or `KREDIT`, optional VAT/PPN and due dates). Recording a PBF invoice does not modify `medicines` stock or `cash_entries` automatically, avoiding double entry.
- `tutup_buku`: Stores closed accounting months (`yyyy-MM`). On Android, `tutup_buku` stays local to SQLite; on Web, `closedMonths` syncs through `apotek/main/web_meta/sync` and is enforced server-side by `firestore.rules`.

### Migrations and sync metadata

Room runs at schema version 18. Schema upgrades before migration automatically trigger `DatabaseProvider` snapshot copies (up to 3 recent backups in `filesDir/db-snapshots/`). Every synced entity carries `remoteId`, `updatedAt` (epoch ms), dirty flag (`kotor`), and soft-delete tombstone (`terhapus`).

## Application layers

Android routes screens in `MainActivity.kt` through `Repository.kt` -> Room DAOs -> SQLite, keeping business rules outside UI composables.

Web mounts `FeedbackProvider` and `StoreProvider` in `App.tsx`, isolating IndexedDB reads/writes (`idb.ts`), conflict resolution (`syncMerge.ts`), and Firestore queries (`firebase.ts`) inside `store.tsx`. Lazy imports split screen bundles (`BerandaScreen`, `KasirScreen`, `StokScreen`, `KeuanganScreen`, `LabaScreen`, `PbfScreen`, `PengingatScreen`, `RiwayatScreen`, `BackupAndTutupBukuScreen`, and owner-only `AuthorityScreen`).

Cross-cutting behaviors shared across both platforms:

- Timezone calculations (`dayKeyID`, `jakartaDayStartMillis`, `formatFullDateWIB`, `formatTimeWIB`, `getWibGreeting`) pin all daily cutoffs, receipts, and reminders to `Asia/Jakarta` (`UTC+7`).
- `kasirDrafts.ts` persists held POS carts locally and validates item quantities against live stock before restoring a cart.
- `AuthorityScreen.tsx` locks owner administration behind an Authority PIN (`pinLength` 4 to 6 stored as hash + salt in `authority/pin`), submits automatically once the target digit length is entered, and enforces a 5-attempt persistent cooldown (`PIN_COOLDOWN_MS = 30s`).

## Business logic and data flows

### Sales transaction (POS)

1. Validate cart item quantities against live stock and block writes into closed months.
2. Check server stock atomically on Web via `computeAtomicStockUpdates` inside a Firestore transaction to prevent concurrent oversell across cashier sessions.
3. Save `sales` and `sale_items` with cost/sell snapshots, decrement `medicines.stock`, and write an automatic `cash_entries` (`source = "sale"`) income row.
4. Render the receipt modal (`58mm` / `80mm`) and trigger Bluetooth print (Android) or `@media print` `#printable-receipt` (Web).

### Inventory and Excel sync

`StokScreen` accepts manual edits, Excel templates, and batch stock imports. `excel.ts` escapes spreadsheet formula prefixes (`=`, `+`, `-`, `@`, tab, carriage return, including leading whitespace) on export to block spreadsheet formula injection, matches existing medicines cleanly on import, and avoids overwriting missing cost prices with `0`.

### Financial reports, monthly closing, and reminders

Gross profit equals `revenue - HPP` using sale-item snapshots (`qty * buyPrice`), and net profit deducts manual `out` cash entries. `Tutup Buku` closes past months (never the active month) and blocks edits, deletes, or cash entries inside locked `yyyy-MM` periods on both client validation and `firestore.rules`. Reminders calculate low stock (`< 10`), expiring batches (`<= 30` days), and `KREDIT` PBF due dates (`<= 7` days or overdue) directly from state when Beranda or Pengingat loads.

### Backup and restore

JSON backups export `medicines`, `sales`, `saleItems`, `cashEntries`, `purchases`, `purchaseItems`, and `suppliers`. On restore (`backup.ts` / `BackupHelper.kt`), the parser validates negative values, orphan children, duplicates, and line math before replacing device records inside one transaction and bumps timestamps (`updatedAt`) so restored rows propagate safely.

## Synchronization strategy and security

### Firestore collections and access control

Web data lives under shared documents at `/apotek/main/{col}/{docId}` (`web_obat`, `web_penjualan`, `web_penjualan_item`, `web_kas`, `web_pbf`, `web_pbf_item`, `web_pemasok`, plus `/apotek/main/web_meta/sync`), allowing an Owner and authorized Kasir staff to share stock and transactions in real time. Android personal mode continues to store non-`web_` collections under `/users/{uid}/...`, while legacy `/users/{uid}/web_*` collections are read-only for one-time migration.

Access rules in `firestore.rules`:

- Email verification required (`request.auth.token.email_verified == true`).
- Membership resolved via `/authority/config` (`emails` and `ownerEmails`, falling back only to `DEFAULT_AUTHORITY_EMAILS` for owners when missing; offline local cache expires after 24 hours and never grants owner access offline).
- `Owner` may write `/authority/config`, read/write `/authority/pin` (PIN changes require `auth_time` within 10 minutes), write `web_meta`, and delete any `web_*` document.
- Authorized `Kasir` users may create/update stock and create sales (`terhapus == false`), but cannot delete documents, edit/delete existing sales or sale-generated cash rows, or write inside `closedMonths`.
- Payload guards validate non-negative 32-bit integers (`<= 2147483647`), string timestamps, payment enums, and matching `remoteId == docId`.

### Merge rules (Last-Write-Wins)

`syncMerge.ts` and `SyncLogic.kt` compare `updatedAt` timestamps in milliseconds: the newer `updatedAt` wins, equal timestamps give priority to tombstones (`terhapus == true`), and parent sale tombstones cascade to orphaned `sale_items`. Local dirty rows (`kotor == true`) and mid-sync POS mutations are preserved while pulling deltas.

### Web hosting headers

`web-app/firebase.json` deploys to Firebase Hosting site `apotek-bdf28` (`apoteklestari.web.id`) with strict HTTP security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, immutable long cache on `/assets/**`, `no-cache` on `/index.html` and `/sw.js`, and Content Security Policy whitelisting Google Identity, Firebase APIs, and Google Fonts while setting `object-src 'none'` and `frame-ancestors 'none'`.

## Build and deployment

### CI workflow (`.github/workflows/main.yml`)

Triggered on pushes/PRs to `main` and `workflow_dispatch`:

- `web-check` (Node 24, working directory `web-app`): installs dependencies with `npm ci`, runs `npx tsc --noEmit`, runs `npm test` (40 unit tests across `tests/wave1.test.mjs` and `tests/wave2.test.mjs`), and verifies `npm run build`.
- `build` (JDK 17): builds and verifies the Android project; signed release builds use `verifyReleaseSigning` in `kotlin-app/app/build.gradle.kts` so missing `signing.properties` fails the build rather than falling back to a debug keystore.

### Common local commands

```bash
# Web unit tests, typecheck, and production build
cd web-app
npm test
npm run build
npx firebase-tools deploy --only hosting

# Android unit tests and debug/release builds
cd kotlin-app
./gradlew testDebugUnitTest
./gradlew assembleDebug
./gradlew assembleRelease
```

Additional references: `docs/ONLINE.md` and `CHANGELOG.md`.
