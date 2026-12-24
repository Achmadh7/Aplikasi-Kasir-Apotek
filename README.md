# Apotek Lestari: Pharmacy POS and Inventory System

[![Build APK](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/actions/workflows/main.yml/badge.svg)](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/actions)
![Version](https://img.shields.io/badge/version-1.3.0-blue.svg)
![Platform](https://img.shields.io/badge/platform-Android%208.0%2B%20%7C%20Web-green.svg)
![Android](https://img.shields.io/badge/Android-Kotlin-purple.svg)
![Web](https://img.shields.io/badge/Web-React%20%7C%20TypeScript-blue.svg)

Apotek Lestari is a pharmacy point-of-sale, inventory, cash ledger, supplier invoice, and profit reporting system built across a native Android app (`kotlin-app/`) and a web PWA (`web-app/`). Both share the same core business rules, Excel spreadsheet format, JSON backup schema, and Firebase backend (`Spark` plan).

Android (`kotlin-app/`) is an offline-first Kotlin and Jetpack Compose app backed by local Room/SQLite (v18). It supports Indonesian and English, light and dark themes, ESC/POS Bluetooth thermal receipt printing, WorkManager auto-backups, and optional Firebase cloud sync.

Web (`web-app/`) is a React 18 and TypeScript PWA hosted at [apoteklestari.web.id](https://apoteklestari.web.id/) using a light-only Emerald Jade design, Inter typography, Google Sign-In gated by `authority/config` (`Owner` and `Kasir` roles), per-table IndexedDB caching, and 2-stage paginated Firestore sync.

## Table of contents

- [Platform overview](#platform-overview)
- [Features](#features)
- [Screenshots](#screenshots)
- [Installation](#installation)
- [Technical stack](#technical-stack)
- [Architecture](#architecture)
- [Configuration](#configuration)
- [Data and privacy](#data-and-privacy)
- [FAQ](#faq)
- [Documentation](#documentation)
- [License](#license)

## Platform overview

### Android application

- Kotlin with Jetpack Compose and Material 3
- Room/SQLite v18 local database (runs completely offline without `google-services.json`)
- Android 8.0 (API 26) minimum, target SDK 36, compile SDK 37
- Bluetooth ESC/POS thermal receipt printing (58mm) and PDF print sharing
- Camera barcode scanning, SAF scheduled auto-backups, and WorkManager cloud sync

### Web application

- React 18 and TypeScript built with Vite and Tailwind CSS (Inter font across all UI tokens)
- State-driven lazy screens (`Dashboard`, `Kasir`, `Stok Obat`, `Keuangan`, `Laporan Laba`, `Faktur PBF`, `Pengingat`, `Riwayat`, `Backup & Tutup Buku`, and `Authority` for Owners)
- Per-table IndexedDB cache (`apotek_lestari_idb`) with dirty-table diff writes and automatic migration from v1 single-blob caches
- Two-stage paginated Firestore sync (catalog and suppliers first so Kasir and Stok open right away, transaction history second) plus real-time `web_obat` delta updates
- Pre-sorted `WeakMap` medicine search index for linear filtering on large catalogs, and browser `window.print()` receipt layout for 58mm and 80mm paper

## Features

### Sales and cashier

- Dashboard showing live WIB time, daily sales totals against yesterday, 7-day revenue chart, alert counters, and recent invoices
- Cashier cart (`Kasir`) supporting barcode lookup, retail (`Ecer`) and wholesale (`Grosir`) unit pricing, held transaction drafts, `Tunai`/`QRIS`/`Transfer` payments, atomic Firestore stock checks, and automatic change calculation
- Sales history (`Riwayat`) with payment-method filters, item search, and thermal receipt reprinting

### Inventory and reminders

- Medicine stock list (`Stok Obat`) tracking buy, sell, and wholesale prices, stock levels (`Aman`, `Sedang`, `Rendah`, `Habis`), expiry dates, and unique barcodes
- Excel `.xlsx`/`.csv` import and export using a shared template across Android and Web, with formula-injection escaping on exports
- Reminders (`Pengingat`) for low stock (`< 10`), medicines expiring within 30 days, and unpaid credit distributor invoices

### Finance, profit, and suppliers

- Cash ledger (`Keuangan`) separating automatic sale income from manual cash-in/cash-out entries
- Profit reports (`Laporan Laba`) calculating revenue, HPP (COGS), gross margin, operational expenses, net profit, and per-medicine sales recaps exportable to `.xlsx`
- Distributor invoices (`Faktur PBF`) and supplier directory (`Pemasok`) with cash/credit tracking, VAT (PPN), and due dates

### Backup, closing, and access control

- JSON backup export and schema-validated restore across all 7 tables
- Monthly book closing (`Tutup Buku`) that locks finalized months from edits or routine sync overwrites
- Web access control (`Authority`) separating `Owner` and `Kasir` permissions in `firestore.rules`, backed by a PBKDF2-SHA256 unlock PIN on `Authority` and `Backup & Tutup Buku`

## Screenshots

<details>
<summary>Click to expand Android screenshots</summary>

| Dashboard | Inventory |
|:---:|:---:|
| <img src="docs/screenshots/beranda.jpg" width="280" alt="Dashboard"> | <img src="docs/screenshots/stok-obat.jpg" width="280" alt="Inventory"> |

| Point of Sale | Financial Management |
|:---:|:---:|
| <img src="docs/screenshots/kasir.jpg" width="280" alt="POS"> | <img src="docs/screenshots/keuangan.jpg" width="280" alt="Finance"> |

| Settings | Profit Reports |
|:---:|:---:|
| <img src="docs/screenshots/menu-lainnya.jpg" width="280" alt="Settings"> | <img src="docs/screenshots/laporan-laba.jpg" width="280" alt="Profit"> |

| Analytics | Reminders |
|:---:|:---:|
| <img src="docs/screenshots/obat-terlaris.jpg" width="280" alt="Analytics"> | <img src="docs/screenshots/pengingat.jpg" width="280" alt="Reminders"> |

| Sales History | Supplier Invoices |
|:---:|:---:|
| <img src="docs/screenshots/riwayat-penjualan.jpg" width="280" alt="History"> | <img src="docs/screenshots/faktur-pbf.jpg" width="280" alt="Invoices"> |

</details>

## Installation

### Android application

Prerequisites: Android 8.0 (API 26) or newer and at least 50 MB of free space.

1. Download the latest APK from [GitHub Releases](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/releases) or from the `Build APK` GitHub Actions workflow.
2. Allow installing from unknown sources if Android prompts you.
3. Open the APK file and follow the installation prompts.

### Web application

Use the live app at [https://apoteklestari.web.id/](https://apoteklestari.web.id/) (installable as a desktop or mobile PWA), or run it locally:

```bash
git clone https://github.com/Achmadh7/Aplikasi-Kasir-Apotek.git
cd Aplikasi-Kasir-Apotek/web-app
npm install
npm run dev
```

For production builds and unit tests:

```bash
npm test
npm run build
```

Supported browsers: Chrome 90+, Firefox 88+, Safari 14+, Edge 90+ with JavaScript and IndexedDB enabled.

## Technical stack

### Android (`kotlin-app/`)

| Component | Technology | Version |
|-----------|-----------|---------|
| Language | Kotlin | Built-in via AGP 9 |
| UI Framework | Jetpack Compose | BOM 2026.09.00 |
| Design System | Material 3 Expressive | 1.5.0-rc01 |
| Navigation | Navigation Compose | 2.10.2 |
| Database | Room (SQLite) | 2.8.5 |
| Auth & Cloud | Firebase Auth & Firestore | BOM 35.2.0 |
| Background Work | WorkManager | 2.12.0 |
| Excel | Apache POI | 5.5.1 |
| Build Tooling | Android Gradle Plugin / Gradle | 9.5.1 / 9.6.0 |
| Unit Tests | JUnit (JVM) | 78 tests |

### Web (`web-app/`)

| Component | Technology | Version |
|-----------|-----------|---------|
| UI Library | React | 18.3.1 |
| Language | TypeScript | 5.6.3 |
| Build Tool | Vite | 5.4.11 |
| Styling | Tailwind CSS | 3.4.15 |
| Icons | Lucide React | 0.460.0 |
| Cloud Client | Firebase JS SDK | 11.0.2 |
| Excel | xlsx-js-style | 1.2.0 |
| Local Cache | IndexedDB (custom wrapper in `idb.ts`) | Native API |
| Unit Tests | Node built-in test runner (`node --test`) | 43 tests |

### Shared Firebase infrastructure (`Spark` free plan)

- Firebase Authentication (Google Sign-In)
- Cloud Firestore (`apotek/main/web_*` shared workspace for Web; `users/{uid}/*` tree for Android) with `firestore.rules`
- Firebase Hosting for `web-app/` (`https://apotek-bdf28.web.app` and `https://apoteklestari.web.id/`)

## Architecture

### Android application (`kotlin-app/`)

```text
kotlin-app/
├── app/src/main/java/id/apotek/lestari/
│   ├── MainActivity.kt
│   ├── ui/
│   │   ├── screens/
│   │   │   ├── BerandaScreen.kt
│   │   │   ├── KasirScreen.kt
│   │   │   ├── StokScreen.kt
│   │   │   ├── KeuanganScreen.kt
│   │   │   ├── LabaScreen.kt
│   │   │   ├── PengingatScreen.kt
│   │   │   ├── RiwayatScreen.kt
│   │   │   ├── PbfScreen.kt
│   │   │   ├── PemasokScreen.kt
│   │   │   ├── TutupBukuScreen.kt
│   │   │   ├── BackupScreen.kt
│   │   │   └── Screens.kt
│   │   ├── theme/Theme.kt
│   │   ├── BluetoothPrinter.kt
│   │   ├── ReceiptShare.kt
│   │   └── LogoData.kt
│   └── data/
│       ├── Repository.kt
│       ├── Models.kt
│       ├── ExcelHelper.kt
│       ├── BackupHelper.kt
│       ├── TutupBukuLogic.kt
│       ├── AutoBackup.kt
│       ├── SyncLogic.kt
│       ├── OnlineSync.kt
│       └── local/AppDatabase.kt
└── .github/workflows/main.yml
```

### Web application (`web-app/`)

```text
web-app/
├── index.html
├── tailwind.config.js
├── firebase.json
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   ├── store.tsx
│   ├── types.ts
│   ├── idb.ts
│   ├── syncMerge.ts
│   ├── firebase.ts
│   ├── backup.ts
│   ├── excel.ts
│   ├── kasirDrafts.ts
│   └── components/
│       ├── AnimatedNumber.tsx
│       ├── AuthorityScreen.tsx
│       ├── BackupAndTutupBukuScreen.tsx
│       ├── BerandaScreen.tsx
│       ├── CouiPrimitives.tsx
│       ├── Feedback.tsx
│       ├── KasirScreen.tsx
│       ├── KeuanganScreen.tsx
│       ├── LabaScreen.tsx
│       ├── PbfScreen.tsx
│       ├── PengingatScreen.tsx
│       ├── ProgressiveList.tsx
│       ├── RiwayatScreen.tsx
│       ├── ScreenShared.tsx
│       ├── Skeleton.tsx
│       ├── StokScreen.tsx
│       └── WelcomePortal.tsx
└── tests/wave2.test.mjs
```

See [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md) for the data model, sync state machine, and security boundary details.

## Configuration

### Using your own Firebase project

The hosted Web app is wired to the `apotek-bdf28` project in `web-app/src/firebase.ts`. To point a self-hosted copy to a different Firebase project:

**Android:**
1. Create a project in [Firebase Console](https://console.firebase.google.com/) and register the Android app `id.apotek.lestari`.
2. Download `google-services.json` into `kotlin-app/app/`.
3. Enable Google Sign-In in Authentication, create a Cloud Firestore database, and deploy `firestore.rules`.

**Web:**
1. Register a Web app in the same Firebase project.
2. Replace `firebaseConfig` in `web-app/src/firebase.ts` with your project credentials.
3. Add your hosting domain to Authorized Domains in Firebase Authentication, then build and deploy with `npm run deploy` inside `web-app/`.

See [docs/ONLINE.md](docs/ONLINE.md) for setup notes.

### Bluetooth thermal printer (Android)

1. Pair your 58mm ESC/POS Bluetooth thermal printer in Android system settings.
2. Open Settings in the app and pick the paired printer from the device list.

### Language settings (Android)

Android supports switching between Indonesian and English in Settings without restarting the app. The Web app uses Indonesian throughout.

## Data and privacy

Android keeps operational records on the device in Room SQLite, saving pre-migration snapshots to `filesDir/db-snapshots/` before Room schema upgrades. Optional Google Sign-In syncs rows to `users/{uid}/` in your Firebase project.

Web keeps cached copies in browser IndexedDB (`apotek_lestari_idb`) and syncs live shared state directly with Cloud Firestore (`apotek/main/web_*`) under `firestore.rules` with no third-party backend server. Create manual JSON backups regularly in `Backup & Tutup Buku` (Web) or `Backup` (Android).

## FAQ

**Does the app work offline?**
Android works fully offline and does not require a Firebase config to build or run. The Web app requires an initial Google Sign-In when a browser has no cached session; after signing in, cached reads and offline sales fall back to local IndexedDB and queue for sync when connectivity returns.

**What are the main differences between Android and Web?**

| Feature | Android | Web |
|---------|---------|-----|
| Full offline without login | Yes | No (needs initial Google login) |
| Cloud Sync (Firestore) | Yes (`users/{uid}/`) | Yes (`apotek/main/web_*`) |
| Receipt Printing | 58mm Bluetooth ESC/POS | Browser print (`58mm` / `80mm`) |
| Excel Import / Export | Yes | Yes |
| Barcode Scanning | Camera scanner + manual | Keyboard/USB scanner + manual |
| Languages & Themes | Indonesian / English, Light / Dark | Indonesian, Light theme |

**Can I transfer data via JSON or Excel?**
Yes. Both clients export and import compatible Excel `.xlsx` medicine sheets (matched by barcode first, then name, category, and unit) and schema-validated JSON backup files. Note that Android syncs to a per-user path (`users/{uid}/`) while Web shares `apotek/main/web_*` across authorized Owner and Kasir accounts, so transferring data between Android and Web is done via JSON backup restore or Excel export/import.

**Why are closed months locked?**
Once a month is closed in `Tutup Buku`, entries in that month cannot be edited or overwritten during routine sync, keeping past financial reports consistent.

**What timezone do reports use?**
All daily cutoffs, monthly closes, invoice dates, and live clocks use `Asia/Jakarta` (WIB).

## Documentation

- [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md): System architecture, Firestore schema, and LWW merge design
- [docs/ONLINE.md](docs/ONLINE.md): Firebase project configuration and online mode notes
- [CHANGELOG.md](CHANGELOG.md): Release notes and change history

## Support

Open an issue on the [GitHub repository](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/issues).

## License

Proprietary. Copyright 2026 Achmad Hidayatullah. All rights reserved. See [LICENSE](LICENSE).
