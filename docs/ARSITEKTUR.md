# Architecture — Apotek Lestari

A short map of the project: code structure, database, and the main data
flows. Written from the code at the current head (app version 1.3.0).

## Overview

Apotek Lestari is an **offline-first** pharmacy cashier and inventory app
with two clients sharing the same data model and Firebase Firestore schema:

1. **Android (`kotlin-app/`)** — primary Kotlin + Jetpack Compose app. All
   data lives locally on the device (Room/SQLite) and every feature works
   without a connection. A single Activity (`MainActivity.kt`) handles
   navigation with a Material 3 Expressive bottom bar (`ShortNavigationBar`):
   **Beranda (Home), Stok (Stock), Kasir (POS), Keuangan (Finance)**, plus a
   **Lainnya (More)** page (Profit, Reminders, Sales History, PBF Invoices,
   Suppliers, Monthly Close / Tutup Buku, Best Sellers, Backup & Restore,
   About). The app is bilingual ID/EN (`tr(id, en)` in `Theme.kt`) and
   supports dark/light mode.
2. **Web (`web-app/`)** — React + TypeScript PWA/desktop companion using
   IndexedDB for local storage and Firebase Web SDK when signed in with
   Google, sharing the Firestore `users/{uid}/` collection tree and backup
   JSON format. See also `README.md` and `docs/ONLINE.md`.

## Tech stack

### Android (`kotlin-app`)

- Kotlin 2.4.21, KSP 2.3.14, Jetpack Compose (Compose BOM 2026.09.00,
  Material 3 Expressive `1.5.0-rc01`)
- Fidelity colour scheme from seed `#0061A4`
- Room `2.8.5` (local SQLite database, `DATABASE_VERSION = 18`) —
  offline-first source of truth
- Firebase (BOM `35.2.0`: Authentication + Cloud Firestore) — optional
  Online Mode; app never requires an account
- WorkManager `2.12.0` (periodic background sync & scheduled auto-backup)
- Apache POI `5.5.1` for Excel (`.xlsx`) import/export
- Android Gradle Plugin `9.5.2`, Gradle wrapper `9.9.2`, JDK 17
- `minSdk 26`, `targetSdk 36`, `compileSdk 37`

### Web (`web-app`)

- React `18.3.1`, TypeScript `5.6.3`, Vite `5.4.11`, Tailwind CSS `3.4.15`
- IndexedDB (`idb.ts`) for local persistence + `syncMerge.ts` for LWW sync
- Firebase JS SDK `11.0.2`, `xlsx-js-style` `1.2.0` for Excel export/import,
  `lucide-react` `0.460.0`

## Project structure

```text
kotlin-app/
  build.gradle.kts            top-level plugin versions only
  app/
    build.gradle.kts          app config + release signing + signing guard
    src/main/java/id/apotek/lestari/
      MainActivity.kt         single Activity: theme, navigation, bottom bar
      data/
        Models.kt             data models (Medicine, Sale, CashEntry, Purchase, ...)
        Repository.kt         single entry point for business logic & queries
        ExcelHelper.kt        stock Excel template/import/export + sales recap
        BackupHelper.kt       JSON backup/restore
        AutoBackup.kt         scheduled SAF folder auto-backup worker
        SyncLogic.kt          pure sync conflict rules (last-write-wins)
        TutupBukuLogic.kt     monthly close helpers (date ranges & validation)
        OnlineSync.kt         Firebase sign-in, SyncManager, periodic worker
        local/AppDatabase.kt  Room entities, DAOs, migrations, DatabaseProvider
      ui/
        theme/                Theme.kt — colour scheme, tr() ID/EN, stockLabel()
        screens/              one file per screen (BerandaScreen, KasirScreen,
                              StokScreen, KeuanganScreen, LabaScreen, PbfScreen,
                              PemasokScreen, PengingatScreen, RiwayatScreen,
                              BackupScreen, TutupBukuScreen)
                              + Screens.kt (shared components & small screens)
        BluetoothPrinter.kt   ESC/POS receipt printing to a paired thermal printer
        ReceiptShare.kt       receipt rendered as an image for sharing
        LogoData.kt           pharmacy logo (Base64) for header & receipts

web-app/
  src/
    App.tsx                   shell, role guard, navigation, lazy screen routes
    store.tsx                 React Context state, IndexedDB persistence, sync loop
    types.ts                  models, WIB formatters, Tutup Buku & numeric helpers
    idb.ts                    IndexedDB store wrapper
    syncMerge.ts              last-write-wins merge matching SyncLogic.kt
    firebase.ts               optional Firebase Auth & Firestore client
    backup.ts                 JSON backup/restore matching BackupHelper.kt
    excel.ts                  Excel import/export matching ExcelHelper.kt
    components/
      AuthorityScreen.tsx     role / PIN lock gate
      ScreenShared.tsx        shared header, stock pill, filter pills, receipt modal
      Feedback.tsx            toast notifications, confirm dialog, Escape stack
      ProgressiveList.tsx     progressive list pagination footer
      AnimatedNumber.tsx      numeric transitions
      Skeleton.tsx            loading skeletons
      BerandaScreen.tsx       Home dashboard & reminders
      StokScreen.tsx          Medicine stock, filters, Excel import/export
      KasirScreen.tsx         POS cart, retail/wholesale, thermal receipt modal
      KeuanganScreen.tsx      Cash ledger & daily cash flow
      LabaScreen.tsx          Profit/HPP report, best-sellers & Excel recap
      PbfScreen.tsx           Distributor invoices & suppliers
      PengingatScreen.tsx     Low stock, expiry, & PBF due-date alerts
      RiwayatScreen.tsx       Sales history & receipt reprint
      BackupAndTutupBukuScreen.tsx  Monthly close & JSON backup/restore
```

Android screens never touch the DAOs directly — everything goes through
`Repository`, so business rules (stock limits, price/buy-price snapshots,
monthly lock guards, cash sources) stay consistent across screens.

## Database (Android Room, version 18)

| Table | Contents |
|---|---|
| `medicines` | Medicines: name, category, unit, buy price (`buyPrice`), retail sell price, wholesale price, stock, expiry date, barcode (unique index). |
| `sales` | Sales: invoice number `INV - dd/MM/yy` (NON-unique index — same-day sales share the display format), total, payment method, paid/change. |
| `sale_items` | Sale lines: name/category/unit snapshots, qty, sell price snapshot, `priceType` ECER/GROSIR, buy-price (`buyPrice`) HPP snapshot, subtotal. |
| `cash_entries` | Cash in/out: `type` in/out, `source` (`sale` = from a sale, `manual` = recorded by hand). |
| `purchases` | PBF invoices: supplier name, invoice number, total including VAT (`ppn`), CASH/KREDIT, due date. |
| `purchase_items` | PBF invoice line items (qty, unit, `buyPrice`, subtotal). |
| `suppliers` | PBF supplier directory: name, contact; picked by the PBF purchase form instead of free typing. |
| `tutup_buku` | Device-local locked months (`bulan` `"yyyy-MM"`, unique index; `ditutupPada`). Never synced to Firestore or JSON backups. |

- Synced tables carry Online Mode columns (`remoteId`, `updatedAt`, `kotor`
  dirty flag, `terhapus` soft-delete flag); `tutup_buku` is strictly
  local per device.
- Sequential migrations `1 → 18` are registered in `AppDatabase.kt`; never
  change the schema without adding a new migration.
- Update safety net: `DatabaseProvider` copies the database file to
  `filesDir/db-snapshots/` (newest 3 kept) before Room opens, whenever the
  package `lastUpdateTime` changed — these copies vanish on uninstall, so
  JSON backup remains the primary protection.
- DAOs: `MedicineDao`, `SaleDao`, `CashDao`, `PurchaseDao`, `SupplierDao`,
  `ClosedMonthDao`.

## Main data flows

**Sales (Kasir).** The cart holds qty per medicine (cannot exceed stock;
`Repository.createSale` and Web `store.tsx` reject over-stock sales) →
sell price (`price`) and cost price (`buyPrice`) are snapshotted per line
into `sale_items` → medicine stock is decremented → one `cash_entries`
row (`in`, `source = "sale"`) is created → receipt modal / image /
Bluetooth ESC/POS print.

**Stock.** Add/edit via form or Excel import (matched on Name+Category+Unit;
carries retail, wholesale, and buy price `buyPrice`). Stock status is
count-based: 0 = Out, 1–9 = Low, 10–15 = Medium, 16+ = Safe
(`stockLabel()` doubles as the internal logic key).

**Finance & profit (HPP).** Cash Balance = all cash in − all cash out (on
the Finance screen, today's balance resets daily at 00:00 WIB to match the
daily drawer). Income Today on Home counts `sales` (`source = "sale"`).
Profit tracks Cost of Goods Sold (HPP = Σ qty × `sale_items.buyPrice`):
Gross Profit = Revenue − HPP, Net Profit = Gross Profit − Operating Costs
(with net margin %, daily chart, and multi-sheet `.xlsx` recap export).

**Monthly close (Tutup Buku).** Locking a finished month (`yyyy-MM` in WIB)
writes a local row to `tutup_buku` (or IndexedDB in `web-app`) so edits/deletes
to sales and manual cash in that month are blocked, while exports remain
available.

**PBF invoices.** Purchase records only: they do **not** modify stock, cash
balance, or sales profit automatically. Credit (KREDIT) purchases carry a due
date, can be marked paid (becoming CASH), and bills due within 7 days
surface in Reminders and on Home. Spending summaries count CASH only.

**Backup & restore.** A single JSON file `{version, app, medicines, sales,
saleItems, cashEntries, purchases, purchaseItems, suppliers}` via SAF / browser
download (can be saved to Drive). Restore replaces data inside one Room
transaction (or IndexedDB transaction on Web) after preview and confirmation.
Android also supports optional daily/weekly background auto-backup via
WorkManager (`AutoBackup.kt`).

**Online Mode (optional).** Sign-in is Google-only under `users/{uid}/` in
Firebase Firestore (owner-only rules in `firestore.rules`). Every write sets
`remoteId`, `updatedAt`, and `kotor = 1`; deletes use `terhapus = 1`
tombstones. Conflicts resolve last-write-wins, with timestamp ties going to
the tombstone (`SyncLogic.kt` / `syncMerge.ts`). Details in `docs/ONLINE.md`.

## Build & release

CI (`.github/workflows/main.yml`) runs `web-check` (`tsc`, `npm test`,
`npm run build`) and Android JVM unit tests (`:app:testDebugUnitTest`) on
push/PR to `main`, plus debug and signed release APK builds on manual
`workflow_dispatch` (fetching keystore & `signing.properties` via Secrets).
`app/build.gradle.kts` enforces `verifyReleaseSigning` so a release build
never falls back to debug signing. Both `kotlin-app` and `web-app` can be
built locally from their respective folders.
