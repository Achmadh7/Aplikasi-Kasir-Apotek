# Architecture Documentation - Apotek Lestari

**Version**: 1.3.0  
**Last Updated**: 2026  
**Architecture Type**: Offline-First, Multi-Platform

## Table of Contents

- [System Overview](#system-overview)
- [Architecture Principles](#architecture-principles)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Data Architecture](#data-architecture)
- [Application Layers](#application-layers)
- [Business Logic & Data Flows](#business-logic--data-flows)
- [Synchronization Strategy](#synchronization-strategy)
- [Build & Deployment](#build--deployment)

## System Overview

Apotek Lestari is an **offline-first pharmacy management system** designed for reliability, data consistency, and seamless user experience across multiple platforms.

### Core Philosophy

```
Local Database (SQLite/IndexedDB)
        ↓
   Single Source of Truth
        ↓
Optional Cloud Sync (Firebase)
```

The system prioritizes local data storage and processing, ensuring all features function without internet connectivity. Cloud synchronization is an optional enhancement, not a requirement.

### Platform Architecture

#### 1. Android Application (`kotlin-app/`)

**Primary Platform** - Native Kotlin + Jetpack Compose

- **Storage**: Room ORM with SQLite database
- **UI Framework**: Material 3 Expressive design system
- **Navigation**: Single Activity with bottom navigation bar
- **Supported Features**: Complete feature set including Bluetooth printing

**Main Modules**:
- **Beranda (Dashboard)**: Revenue, expenses, and business metrics
- **Kasir (Point of Sale)**: Transaction processing with cart management
- **Stok (Inventory)**: Medicine stock management with Excel integration
- **Keuangan (Finance)**: Cash flow tracking and entries
- **Lainnya (More)**: Additional features including reports, backups, and settings

**Capabilities**:
- Bilingual interface (Indonesian/English)
- Dark/Light theme support
- Offline operation with optional cloud sync
- Bluetooth thermal receipt printing
- Excel import/export functionality

#### 2. Web Application (`web-app/`)

**Companion Platform** - React + TypeScript PWA

- **Storage**: IndexedDB for client-side persistence
- **UI Framework**: React with Tailwind CSS
- **Authentication**: Firebase Auth (Google Sign-In)
- **Deployment**: Progressive Web App for desktop/tablet use

**Features**:
- Shares data model with Android via Firestore sync
- Compatible JSON backup format
- Full CRUD operations on inventory and sales
- Real-time synchronization when online

## Architecture Principles

### 1. Offline-First Design
- **Local database is the source of truth** - All operations work without internet
- **Cloud sync is optional** - Application functions fully without Firebase configuration
- **Background synchronization** - Transparent sync when connectivity is available

### 2. Data Integrity
- **Transaction-based operations** - Database consistency via Room transactions
- **Automatic backups** - Pre-migration snapshots protect against update failures
- **Soft deletes** - Preserve data history for synchronization conflict resolution
- **Monthly locking** - Prevent modification of closed accounting periods

### 3. Separation of Concerns
- **Repository pattern** - Centralized business logic layer
- **Single Activity architecture** - Simplified navigation with Compose
- **UI/Data layer separation** - Screens never access DAOs directly
- **Clear data flows** - Predictable state management

### 4. Performance & UX
- **Lazy loading** - Pagination for large datasets
- **Progressive rendering** - Skeleton states during data loading
- **Background processing** - WorkManager for scheduled tasks
- **Instant theme switching** - No restart required for UI changes

## Technology Stack

### Android Platform (`kotlin-app`)

#### Core Technologies
| Component | Technology | Version | Purpose |
|-----------|-----------|---------|---------|
| Language | Kotlin | 2.4.21 | Primary development language |
| Compiler | KSP | 2.3.14 | Kotlin Symbol Processing |
| UI Framework | Jetpack Compose | BOM 2026.09.00 | Declarative UI |
| Design System | Material 3 Expressive | 1.5.0-rc01 | UI components & theming |
| Database | Room | 2.8.5 | SQLite ORM |
| Dependency Injection | Manual | - | Lightweight DI via Repository |

#### Android SDK Configuration
```kotlin
minSdk = 26        // Android 8.0 Oreo
targetSdk = 36     // Android 14
compileSdk = 37    // Latest SDK features
```

#### Key Libraries
| Library | Version | Purpose |
|---------|---------|---------|
| Firebase BOM | 35.2.0 | Authentication & Firestore |
| WorkManager | 2.12.0 | Background sync & scheduled tasks |
| Apache POI | 5.5.1 | Excel file operations |
| Navigation Compose | 2.10.2 | Screen navigation |

#### Build Tools
- **Android Gradle Plugin**: 9.5.2
- **Gradle Wrapper**: 9.9.2
- **JDK**: 17

#### Design System
- **Color Scheme**: Material Fidelity style from seed `#0061A4`
- **Theme Support**: Dynamic light/dark switching
- **Typography**: Material 3 type scale
- **Motion**: Expressive motion scheme

### Web Platform (`web-app`)

#### Core Stack
| Component | Technology | Version |
|-----------|-----------|---------|
| Framework | React | 18.3.1 |
| Language | TypeScript | 5.6.3 |
| Build Tool | Vite | 5.4.11 |
| Styling | Tailwind CSS | 3.4.15 |
| Database | IndexedDB | Native |
| Icons | Lucide React | 0.460.0 |

#### Key Libraries
| Library | Version | Purpose |
|---------|---------|---------|
| Firebase JS SDK | 11.0.2 | Authentication & sync |
| xlsx-js-style | 1.2.0 | Excel import/export |
| React Router | Latest | Client-side routing |

### Shared Technologies

#### Cloud Infrastructure (Optional)
- **Firebase Authentication**: Google Sign-In only
- **Cloud Firestore**: NoSQL document database
- **Security Rules**: Owner-only data access patterns

#### Data Exchange Formats
- **JSON**: Backup/restore format
- **XLSX**: Excel import/export (Apache POI / xlsx-js-style)
- **ESC/POS**: Thermal printer protocol (Android only)

## Project Structure

### Android Application Architecture

```
kotlin-app/
├── build.gradle.kts                    # Root build configuration
│
└── app/
    ├── build.gradle.kts                # App module configuration
    │                                   # - Dependencies
    │                                   # - Release signing configuration
    │                                   # - Build variants
    │
    └── src/main/java/id/apotek/lestari/
        │
        ├── MainActivity.kt             # Application Entry Point
        │                               # - Theme provider
        │                               # - Bottom navigation setup
        │                               # - Screen routing
        │
        ├── data/                       # Data Layer
        │   ├── Models.kt               # Domain models
        │   │                           # - Medicine, Sale, SaleItem
        │   │                           # - CashEntry, Purchase, PurchaseItem
        │   │                           # - Supplier, ClosedMonth
        │   │
        │   ├── Repository.kt           # Business Logic Layer
        │   │                           # - Single entry point for all operations
        │   │                           # - Enforces business rules
        │   │                           # - Stock validation
        │   │                           # - Monthly lock guards
        │   │
        │   ├── ExcelHelper.kt          # Excel Operations
        │   │                           # - Stock template generation
        │   │                           # - Import/export with Apache POI
        │   │                           # - Sales recap (multi-sheet)
        │   │
        │   ├── BackupHelper.kt         # Backup & Restore
        │   │                           # - JSON serialization
        │   │                           # - Preview before restore
        │   │                           # - Transaction-based restore
        │   │
        │   ├── AutoBackup.kt           # Scheduled Backups
        │   │                           # - WorkManager worker
        │   │                           # - SAF folder auto-backup
        │   │                           # - Daily/weekly schedule
        │   │
        │   ├── SyncLogic.kt            # Sync Conflict Resolution
        │   │                           # - Last-write-wins algorithm
        │   │                           # - Pure functions (no side effects)
        │   │
        │   ├── TutupBukuLogic.kt       # Monthly Close Logic
        │   │                           # - Date range validation (WIB)
        │   │                           # - Lock enforcement
        │   │
        │   ├── OnlineSync.kt           # Firebase Integration
        │   │                           # - Authentication flow
        │   │                           # - SyncManager
        │   │                           # - Periodic sync worker
        │   │
        │   └── local/                  # Database Layer
        │       ├── AppDatabase.kt      # Room database definition
        │       ├── Entities.kt         # Database entities
        │       ├── DAOs.kt             # Data Access Objects
        │       ├── Migrations.kt       # Schema migrations (v1-v18)
        │       └── DatabaseProvider.kt # Database factory
        │                               # - Pre-migration backup
        │                               # - Version detection
        │
        ├── ui/                         # Presentation Layer
        │   │
        │   ├── theme/                  # Design System
        │   │   └── Theme.kt            # Material 3 configuration
        │   │                           # - Color scheme (Fidelity)
        │   │                           # - Typography scale
        │   │                           # - tr() bilingual function
        │   │                           # - Stock status helpers
        │   │                           # - Currency formatters
        │   │
        │   ├── screens/                # Feature Screens
        │   │   ├── Screens.kt          # Shared components
        │   │   ├── BerandaScreen.kt    # Dashboard
        │   │   ├── KasirScreen.kt      # Point of Sale
        │   │   ├── StokScreen.kt       # Inventory management
        │   │   ├── KeuanganScreen.kt   # Cash flow tracking
        │   │   ├── LabaScreen.kt       # Profit reports & analytics
        │   │   ├── PbfScreen.kt        # Supplier invoices
        │   │   ├── PemasokScreen.kt    # Supplier directory
        │   │   ├── PengingatScreen.kt  # Reminders & alerts
        │   │   ├── RiwayatScreen.kt    # Sales history
        │   │   ├── BackupScreen.kt     # Backup & About
        │   │   └── TutupBukuScreen.kt  # Monthly closing
        │   │
        │   ├── BluetoothPrinter.kt     # Receipt Printing
        │   │                           # - ESC/POS protocol
        │   │                           # - Bluetooth device pairing
        │   │                           # - 58mm thermal printer support
        │   │
        │   ├── ReceiptShare.kt         # Receipt Rendering
        │   │                           # - Image generation
        │   │                           # - Share intent
        │   │
        │   └── LogoData.kt             # Branding Assets
        │                               # - Base64 logo for receipts
        │
        └── resources/
            ├── values/                 # Resources
            └── google-services.json    # Firebase config (optional)
```

### Web Application Architecture

```
web-app/
├── src/
│   ├── App.tsx                        # Application Shell
│   │                                  # - Role guard
│   │                                  # - Navigation
│   │                                  # - Lazy route loading
│   │
│   ├── store.tsx                      # State Management
│   │                                  # - React Context
│   │                                  # - IndexedDB persistence
│   │                                  # - Sync loop orchestration
│   │
│   ├── types.ts                       # Type Definitions
│   │                                  # - Domain models
│   │                                  # - WIB date formatters
│   │                                  # - Helper functions
│   │
│   ├── idb.ts                         # IndexedDB Wrapper
│   │                                  # - Client-side storage
│   │                                  # - Transaction management
│   │
│   ├── syncMerge.ts                   # Synchronization
│   │                                  # - Last-write-wins merge
│   │                                  # - Matches SyncLogic.kt
│   │
│   ├── firebase.ts                    # Firebase Client
│   │                                  # - Auth configuration
│   │                                  # - Firestore client
│   │
│   ├── backup.ts                      # Backup Operations
│   │                                  # - JSON export/import
│   │                                  # - Compatible with Android format
│   │
│   ├── excel.ts                       # Excel Operations
│   │                                  # - XLSX export/import
│   │                                  # - Matches Android templates
│   │
│   └── components/                    # React Components
│       ├── AuthorityScreen.tsx        # Role/PIN gate
│       ├── ScreenShared.tsx           # Shared UI elements
│       ├── Feedback.tsx               # Notifications & dialogs
│       ├── ProgressiveList.tsx        # Pagination
│       ├── AnimatedNumber.tsx         # Numeric transitions
│       ├── Skeleton.tsx               # Loading states
│       ├── BerandaScreen.tsx          # Dashboard
│       ├── StokScreen.tsx             # Inventory
│       ├── KasirScreen.tsx            # Point of Sale
│       ├── KeuanganScreen.tsx         # Finance
│       ├── LabaScreen.tsx             # Profit reports
│       ├── PbfScreen.tsx              # Invoices & suppliers
│       ├── PengingatScreen.tsx        # Reminders
│       ├── RiwayatScreen.tsx          # Sales history
│       └── BackupAndTutupBukuScreen.tsx  # Backup & monthly close
│
└── package.json                       # Dependencies & scripts
```

### Key Design Patterns

#### Repository Pattern
```
Screens → Repository → DAOs → Database
         ↓
    Business Rules
    - Stock validation
    - Price snapshots
    - Lock enforcement
```

All screens access data through the `Repository` class, ensuring:
- Consistent business logic application
- Single point of modification
- Testable business rules
- Clear separation of concerns

#### Single Activity Architecture
```
MainActivity
    ├── Bottom Navigation (ShortNavigationBar)
    ├── Theme Provider
    └── Navigation Graph
        ├── Dashboard
        ├── Inventory
        ├── Point of Sale
        ├── Finance
        └── More (Settings & Reports)
```

## Data Architecture

### Database Schema (Room v18)

#### Entity Relationship Diagram

```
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
├─ barcode (unique)                     │
└─ remoteId, updatedAt...               ├──── sale_items
                                        │     ├─ id (PK)
                                        │     ├─ saleId (FK → sales)
purchases                               │     ├─ name (snapshot)
├─ id (PK)                              │     ├─ category (snapshot)
├─ supplierName                         │     ├─ unit (snapshot)
├─ invoiceNumber                        │     ├─ quantity
├─ timestamp                            │     ├─ sellPrice (snapshot)
├─ total                                │     ├─ buyPrice (snapshot for HPP)
├─ ppn (VAT)                            │     ├─ priceType (ECER/GROSIR)
├─ paymentType                          │     ├─ subtotal
├─ dueDate                              │     └─ remoteId, updatedAt...
├─ isPaid                               │
└─ remoteId, updatedAt...               └──── cash_entries
        │                                     ├─ id (PK)
        └──── purchase_items                  ├─ timestamp
              ├─ id (PK)                      ├─ type (IN/OUT)
              ├─ purchaseId (FK)              ├─ amount
              ├─ medicineName                 ├─ source (sale/manual)
              ├─ quantity                     ├─ description
              ├─ unit                         ├─ saleId (FK → sales, nullable)
              ├─ buyPrice                     └─ remoteId, updatedAt...
              ├─ subtotal
              └─ remoteId, updatedAt...

suppliers                    tutup_buku (local only)
├─ id (PK)                  ├─ id (PK)
├─ name                     ├─ bulan (yyyy-MM, unique)
├─ contact                  └─ ditutupPada (timestamp)
└─ remoteId, updatedAt...
```

### Table Definitions

#### `medicines` - Medicine Inventory
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | Long | PK, Auto | Unique identifier |
| name | String | NOT NULL | Medicine name |
| category | String | NOT NULL | Category/classification |
| unit | String | NOT NULL | Unit of measure (tablet, bottle, etc) |
| buyPrice | Double | NOT NULL | Purchase price (for HPP calculation) |
| sellPrice | Double | NOT NULL | Retail sell price |
| wholeSalePrice | Double | NOT NULL | Wholesale price |
| stock | Int | NOT NULL | Current quantity in stock |
| expiryDate | String | Nullable | Expiry date (yyyy-MM-dd) |
| barcode | String | Unique | Product barcode |
| remoteId | String | Nullable | Firestore document ID |
| updatedAt | Long | NOT NULL | Last update timestamp (ms) |
| kotor | Boolean | Default: false | Dirty flag for sync |
| terhapus | Boolean | Default: false | Soft delete flag |

**Stock Status Logic**:
- **Out of Stock**: `stock == 0`
- **Low**: `stock >= 1 && stock <= 9`
- **Medium**: `stock >= 10 && stock <= 15`
- **Safe**: `stock >= 16`

#### `sales` - Sales Transactions
| Column | Type | Description |
|--------|------|-------------|
| id | Long | PK, Auto-generated |
| invoiceNumber | String | Format: `INV - dd/MM/yy` (indexed, non-unique) |
| timestamp | Long | Transaction time (ms since epoch, WIB) |
| total | Double | Total sale amount |
| paymentMethod | String | CASH, QRIS, TRANSFER |
| paidAmount | Double | Amount paid by customer |
| changeAmount | Double | Change returned |
| remoteId, updatedAt, kotor, terhapus | Sync columns | |

#### `sale_items` - Sale Line Items
| Column | Type | Description |
|--------|------|-------------|
| id | Long | PK, Auto |
| saleId | Long | FK → sales.id |
| name | String | Medicine name (snapshot) |
| category | String | Category (snapshot) |
| unit | String | Unit (snapshot) |
| quantity | Int | Quantity sold |
| sellPrice | Double | Price per unit (snapshot) |
| buyPrice | Double | Cost per unit for HPP (snapshot) |
| priceType | String | ECER (retail) or GROSIR (wholesale) |
| subtotal | Double | quantity × sellPrice |
| remoteId, updatedAt, kotor, terhapus | Sync columns | |

**Snapshots**: Price and product details are captured at sale time to preserve historical accuracy even if the medicine record changes later.

#### `cash_entries` - Cash Flow Records
| Column | Type | Description |
|--------|------|-------------|
| id | Long | PK, Auto |
| timestamp | Long | Entry time (ms) |
| type | String | IN or OUT |
| amount | Double | Amount |
| source | String | "sale" (from POS) or "manual" (manual entry) |
| description | String | Optional note |
| saleId | Long | FK → sales.id (nullable, only for source=sale) |
| remoteId, updatedAt, kotor, terhapus | Sync columns | |

**Cash Balance Calculation**:
```kotlin
balance = Σ(IN entries) - Σ(OUT entries)
dailyBalance = balance filtered by today (resets at 00:00 WIB)
```

#### `purchases` - Supplier Purchase Orders
| Column | Type | Description |
|--------|------|-------------|
| id | Long | PK, Auto |
| supplierName | String | Supplier/distributor name |
| invoiceNumber | String | Supplier's invoice number |
| timestamp | Long | Purchase date |
| total | Double | Total amount including VAT |
| ppn | Double | VAT amount |
| paymentType | String | CASH or KREDIT |
| dueDate | Long | Payment due date (for KREDIT) |
| isPaid | Boolean | Payment status |
| remoteId, updatedAt, kotor, terhapus | Sync columns | |

**Important**: Purchase records do NOT automatically affect inventory stock or cash balance. They are records only.

#### `purchase_items` - Purchase Line Items
| Column | Type | Description |
|--------|------|-------------|
| id | Long | PK, Auto |
| purchaseId | Long | FK → purchases.id |
| medicineName | String | Medicine name |
| quantity | Int | Quantity purchased |
| unit | String | Unit of measure |
| buyPrice | Double | Purchase price per unit |
| subtotal | Double | quantity × buyPrice |
| remoteId, updatedAt, kotor, terhapus | Sync columns | |

#### `suppliers` - Supplier Directory
| Column | Type | Description |
|--------|------|-------------|
| id | Long | PK, Auto |
| name | String | Supplier name |
| contact | String | Phone/email |
| remoteId, updatedAt, kotor, terhapus | Sync columns | |

#### `tutup_buku` - Closed Accounting Periods (Local Only)
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | Long | PK, Auto | Unique identifier |
| bulan | String | Unique | Month in format "yyyy-MM" |
| ditutupPada | Long | NOT NULL | Timestamp when closed |

**Note**: This table is never synchronized to Firestore or included in backups. Each device maintains its own lock state.

### Database Versioning & Migrations

**Current Version**: 18

**Migration History**:
- v1-v13: Initial schema and early iterations
- v14: Retired stored buy prices (moved to snapshot model)
- v15: Added supplier directory (`suppliers` table)
- v16: Added sync indexes for performance
- v17: Backfilled `updatedAt` timestamps on item tables
- v18: Added `tutup_buku` table for monthly closing

**Migration Safety**:
- All migrations are tested in CI
- `DatabaseProvider` creates automatic pre-migration backups
- Backups stored in `filesDir/db-snapshots/` (3 most recent)
- Manual backup recommended before major updates

### Sync Columns (Online Mode)

Every synced entity includes:
- **remoteId**: Firestore document ID (nullable until first sync)
- **updatedAt**: Timestamp in milliseconds (last modification)
- **kotor** (dirty): Boolean flag indicating local changes not yet synced
- **terhapus** (deleted): Boolean soft delete flag for tombstone synchronization

### Indices & Performance

**Indexed Columns**:
- `medicines.barcode` (UNIQUE)
- `sales.invoiceNumber` (NON-UNIQUE, for same-day lookups)
- `tutup_buku.bulan` (UNIQUE)
- Foreign key indices on all relationship columns

## Application Layers

### Layer Architecture

```
┌─────────────────────────────────────────┐
│         Presentation Layer              │
│   (UI Screens - Jetpack Compose)       │
│   - BerandaScreen, KasirScreen, etc.   │
│   - User interactions                   │
│   - State observation                   │
└──────────────┬──────────────────────────┘
               │
               ↓
┌─────────────────────────────────────────┐
│        Business Logic Layer             │
│          (Repository.kt)                │
│   - Business rules enforcement          │
│   - Stock validation                    │
│   - Price calculations                  │
│   - Transaction management              │
│   - Monthly lock checks                 │
└──────────────┬──────────────────────────┘
               │
               ↓
┌─────────────────────────────────────────┐
│         Data Access Layer               │
│        (DAOs - Room)                    │
│   - MedicineDao                         │
│   - SaleDao                             │
│   - CashDao                             │
│   - PurchaseDao                         │
│   - SupplierDao                         │
│   - ClosedMonthDao                      │
└──────────────┬──────────────────────────┘
               │
               ↓
┌─────────────────────────────────────────┐
│          Database Layer                 │
│       (SQLite via Room)                 │
│   - Persistent storage                  │
│   - ACID transactions                   │
│   - Indices & constraints               │
└─────────────────────────────────────────┘
```

### Presentation Layer

**Responsibility**: User interface and interaction handling

**Key Components**:
- Jetpack Compose screens
- Material 3 UI components
- State management with `remember` and `mutableStateOf`
- Navigation handling

**Example Flow**:
```kotlin
@Composable
fun KasirScreen(repository: Repository) {
    val cart by remember { mutableStateOf(mutableMapOf<Long, Int>()) }
    
    // User adds item to cart
    Button(onClick = { cart[medicineId] = quantity }) {
        Text("Add to Cart")
    }
    
    // Complete sale through repository
    Button(onClick = { 
        repository.createSale(cart, paymentMethod) 
    }) {
        Text("Complete Sale")
    }
}
```

### Business Logic Layer (Repository)

**Responsibility**: Enforce business rules and orchestrate data operations

**Key Methods**:
```kotlin
class Repository(private val database: AppDatabase) {
    
    // Stock validation before sale
    suspend fun createSale(
        cart: Map<Long, Int>,
        paymentMethod: PaymentMethod
    ): Result<Sale> {
        // 1. Validate stock availability
        // 2. Check monthly lock status
        // 3. Snapshot prices
        // 4. Create sale with transaction
        // 5. Decrement stock
        // 6. Create cash entry
    }
    
    // Enforce monthly locks
    suspend fun isMonthClosed(timestamp: Long): Boolean {
        val month = formatToMonthString(timestamp) // yyyy-MM
        return closedMonthDao.getByMonth(month) != null
    }
    
    // Business rules for stock updates
    suspend fun updateMedicineStock(
        medicineId: Long, 
        newStock: Int
    ): Result<Unit> {
        require(newStock >= 0) { "Stock cannot be negative" }
        // Update with validation
    }
}
```

**Enforced Business Rules**:
1. **Stock cannot go negative** - Sales rejected if insufficient stock
2. **Monthly locks are immutable** - Closed months cannot be modified
3. **Price snapshots** - Sale items capture prices at transaction time
4. **HPP tracking** - Buy prices snapshotted for accurate profit calculation
5. **Cash source tracking** - Automatic vs manual entries distinguished
6. **Transaction atomicity** - Multi-table operations in single transaction

### Data Access Layer (DAOs)

**Responsibility**: Database CRUD operations

**Example DAO**:
```kotlin
@Dao
interface SaleDao {
    @Query("SELECT * FROM sales WHERE timestamp >= :startTime AND timestamp < :endTime ORDER BY timestamp DESC")
    suspend fun getSalesByDateRange(startTime: Long, endTime: Long): List<Sale>
    
    @Insert
    suspend fun insert(sale: Sale): Long
    
    @Update
    suspend fun update(sale: Sale)
    
    @Query("UPDATE sales SET terhapus = 1, updatedAt = :now WHERE id = :id")
    suspend fun softDelete(id: Long, now: Long)
    
    @Transaction
    @Query("SELECT * FROM sales WHERE id = :id")
    suspend fun getSaleWithItems(id: Long): SaleWithItems
}
```

**Transaction Support**:
```kotlin
@Transaction
suspend fun createSaleTransaction(sale: Sale, items: List<SaleItem>, cashEntry: CashEntry) {
    val saleId = saleDao.insert(sale)
    items.forEach { it.saleId = saleId }
    saleItemDao.insertAll(items)
    cashDao.insert(cashEntry)
    // All or nothing - automatic rollback on error
}
```

### Cross-Cutting Concerns

#### 1. Timezone Handling (WIB)
All date/time operations use Asia/Jakarta timezone:
```kotlin
val wibZone = ZoneId.of("Asia/Jakarta")
val todayStart = LocalDate.now(wibZone).atStartOfDay(wibZone).toInstant().toEpochMilli()
```

#### 2. Internationalization
Bilingual support via inline translation function:
```kotlin
fun tr(id: String, en: String): String {
    return if (currentLanguage == "id") id else en
}

// Usage
Text(tr("Beranda", "Dashboard"))
```

#### 3. Error Handling
Result-based error handling pattern:
```kotlin
sealed class Result<out T> {
    data class Success<T>(val data: T) : Result<T>()
    data class Error(val message: String) : Result<Nothing>()
}
```

#### 4. Background Work
WorkManager for scheduled tasks:
```kotlin
// Periodic sync every 6 hours
val syncWork = PeriodicWorkRequestBuilder<SyncWorker>(6, TimeUnit.HOURS)
    .setConstraints(
        Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
    )
    .build()
```

## Business Logic & Data Flows

### 1. Sales Transaction Flow (Point of Sale)

```
┌─────────────┐
│   User adds │
│ items to    │
│   cart      │
└──────┬──────┘
       │
       ↓
┌─────────────────────────────────────┐
│  Kasir Screen (UI)                  │
│  - Display cart items               │
│  - Calculate totals                 │
│  - Select payment method            │
│  - Enter amount paid                │
└──────┬──────────────────────────────┘
       │
       ↓ User clicks "Complete Sale"
       │
┌──────▼──────────────────────────────┐
│  Repository.createSale()            │
│                                     │
│  1. Validate stock availability     │
│     ✓ Each item qty ≤ current stock│
│                                     │
│  2. Check monthly lock              │
│     ✓ Current month not closed      │
│                                     │
│  3. Begin transaction               │
│     a) Create Sale record           │
│        - Generate invoice number    │
│        - Calculate total            │
│        - Store payment details      │
│                                     │
│     b) Create SaleItem records      │
│        - Snapshot: name, category,  │
│          unit, sellPrice, buyPrice  │
│        - Calculate subtotals        │
│                                     │
│     c) Update Medicine stock        │
│        - Decrement by qty sold      │
│        - Set kotor = true (dirty)   │
│                                     │
│     d) Create CashEntry             │
│        - type = IN                  │
│        - source = "sale"            │
│        - amount = total             │
│        - link to sale ID            │
│                                     │
│  4. Commit transaction              │
│     (All or nothing)                │
└──────┬──────────────────────────────┘
       │
       ↓ Success
       │
┌──────▼──────────────────────────────┐
│  UI Update                          │
│  - Show success message             │
│  - Display receipt                  │
│  - Offer print/share options        │
│  - Clear cart                       │
│  - Trigger sync (if online)         │
└─────────────────────────────────────┘
```

**Key Business Rules**:
- **Stock Validation**: Cannot sell more than available stock
- **Price Snapshot**: Preserves pricing at transaction time
- **HPP Tracking**: Buy price (buyPrice) snapshotted for profit calculation
- **Atomic Transaction**: All database changes succeed or fail together
- **Cash Linkage**: Sale automatically creates matching cash entry

**HPP (Cost of Goods Sold) Calculation**:
```kotlin
// At sale time
saleItem.buyPrice = medicine.buyPrice  // Snapshot cost price
saleItem.sellPrice = medicine.sellPrice // Snapshot sell price

// For profit reporting
hpp = Σ(saleItem.quantity × saleItem.buyPrice)
revenue = Σ(saleItem.quantity × saleItem.sellPrice)
grossProfit = revenue - hpp
```

### 2. Inventory Management Flow

```
┌─────────────────────────────────────┐
│  Stock Update Sources               │
│                                     │
│  1. Manual Form Entry               │
│  2. Excel Import                    │
│  3. Automatic (from sales)          │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Repository Stock Operations        │
│                                     │
│  Add Medicine:                      │
│  - Validate required fields         │
│  - Check barcode uniqueness         │
│  - Set initial stock                │
│  - Set prices (buy, sell, wholesale)│
│                                     │
│  Update Medicine:                   │
│  - Modify product details           │
│  - Adjust stock levels              │
│  - Update pricing                   │
│                                     │
│  Excel Import:                      │
│  - Match by: name + category + unit │
│  - Update existing or create new    │
│  - Validate all fields              │
│  - Batch transaction                │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Stock Status Classification        │
│                                     │
│  Out of Stock: stock == 0           │
│  Low: 1 ≤ stock ≤ 9                 │
│  Medium: 10 ≤ stock ≤ 15            │
│  Safe: stock ≥ 16                   │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Reminders Triggered                │
│  - Low/Out of stock alerts          │
│  - Expiry date warnings             │
│    (within 30 days)                 │
└─────────────────────────────────────┘
```

**Excel Import Matching Logic**:
```kotlin
// Match existing medicine by composite key
val existing = medicines.find { 
    it.name == row.name && 
    it.category == row.category && 
    it.unit == row.unit 
}

if (existing != null) {
    // Update existing medicine
    existing.copy(
        buyPrice = row.buyPrice,
        sellPrice = row.sellPrice,
        stock = row.stock,
        // ... other fields
    )
} else {
    // Create new medicine
    Medicine(
        name = row.name,
        category = row.category,
        // ... from row
    )
}
```

### 3. Financial Tracking Flow

```
┌─────────────────────────────────────┐
│  Cash Entry Sources                 │
│                                     │
│  Automatic:                         │
│  - Sales (source = "sale")          │
│                                     │
│  Manual:                            │
│  - Cash in (income, deposits)       │
│  - Cash out (expenses, withdrawals) │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Cash Balance Calculation           │
│                                     │
│  Total Balance:                     │
│  Σ(IN entries) - Σ(OUT entries)     │
│                                     │
│  Daily Balance (Finance screen):    │
│  Filter by: timestamp >= today 00:00│
│  Resets automatically at midnight   │
│                                     │
│  7-Day Cash Flow Chart:             │
│  Daily IN vs OUT for past 7 days    │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Profit Calculation                 │
│                                     │
│  Revenue = Σ(sale.total)            │
│                                     │
│  HPP = Σ(saleItem.qty × buyPrice)   │
│                                     │
│  Gross Profit = Revenue - HPP       │
│                                     │
│  Operating Costs =                  │
│    Σ(manual OUT entries)            │
│                                     │
│  Net Profit =                       │
│    Gross Profit - Operating Costs   │
│                                     │
│  Net Margin % =                     │
│    (Net Profit / Revenue) × 100     │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Financial Reports                  │
│  - Revenue breakdown                │
│  - Expense categories               │
│  - Daily profit chart               │
│  - Excel export (multi-sheet)       │
└─────────────────────────────────────┘
```

**Cash Flow Timeline**:
```
Daily Cash Balance (Finance Screen):
├─ 00:00 WIB: Balance resets to 0
├─ 09:00: Sale +100,000 → Balance: 100,000
├─ 10:30: Expense -20,000 → Balance: 80,000
├─ 15:00: Sale +150,000 → Balance: 230,000
└─ 23:59: End of day → Balance: 230,000

00:00 WIB next day: Balance resets to 0
(Historical data preserved, only display resets)
```

### 4. Supplier Purchase Order Flow

```
┌─────────────────────────────────────┐
│  User Creates PBF Invoice           │
│  - Select/enter supplier            │
│  - Enter invoice details            │
│  - Add line items                   │
│  - Set payment terms                │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Repository.createPurchase()        │
│                                     │
│  1. Create Purchase record          │
│     - Supplier name                 │
│     - Invoice number                │
│     - Total (including VAT/PPN)     │
│     - Payment type (CASH/KREDIT)    │
│     - Due date (if KREDIT)          │
│                                     │
│  2. Create PurchaseItem records     │
│     - Medicine name                 │
│     - Quantity                      │
│     - Buy price                     │
│                                     │
│  3. NO stock update                 │
│  4. NO cash entry                   │
│                                     │
│  Record only - manual stock/cash    │
│  updates done separately            │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Due Date Reminders                 │
│  - Track KREDIT purchases           │
│  - Alert 7 days before due          │
│  - Display in Dashboard reminders   │
│  - Mark as paid when settled        │
└─────────────────────────────────────┘
```

**Important**: Purchase orders are **record-keeping only**. They do not:
- Modify medicine stock automatically
- Create cash entries
- Affect financial calculations

This design prevents accidental double-entry when stock is added manually.

### 5. Monthly Close Flow (Tutup Buku)

```
┌─────────────────────────────────────┐
│  User Initiates Monthly Close       │
│  - Select completed month           │
│  - Review summary                   │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Repository.closeMonth()            │
│                                     │
│  1. Validation                      │
│     ✓ Month is in the past          │
│     ✓ Not already closed            │
│     ✓ Current month cannot be closed│
│                                     │
│  2. Generate Excel Report           │
│     Sheet 1: Daily recap            │
│     Sheet 2: Per-medicine summary   │
│                                     │
│  3. Create ClosedMonth record       │
│     - bulan: "yyyy-MM"              │
│     - ditutupPada: timestamp        │
│                                     │
│  4. Lock enforcement activated      │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Lock Enforcement                   │
│                                     │
│  All operations check:              │
│  if (isMonthClosed(recordDate)) {   │
│      throw LockedMonthException     │
│  }                                  │
│                                     │
│  Blocked operations:                │
│  - Edit sales in locked month       │
│  - Delete sales in locked month     │
│  - Modify cash entries in month     │
│                                     │
│  Allowed operations:                │
│  - View historical data             │
│  - Export reports                   │
│  - Print receipts                   │
└─────────────────────────────────────┘
```

**Note**: Monthly locks are stored locally only (`tutup_buku` table) and are **not synchronized** to cloud or included in backups. Each device maintains its own lock state.

### 6. Reminder System

```
┌─────────────────────────────────────┐
│  Reminder Categories                │
│                                     │
│  1. Stock Alerts                    │
│     - Low stock (1-9 units)         │
│     - Out of stock (0 units)        │
│                                     │
│  2. Expiry Warnings                 │
│     - Expiring within 30 days       │
│     - Already expired               │
│                                     │
│  3. Payment Reminders               │
│     - KREDIT purchases              │
│     - Due within 7 days             │
│     - Overdue payments              │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Real-Time Calculation              │
│  (No scheduled jobs)                │
│                                     │
│  On Dashboard load:                 │
│  - Query medicines WHERE stock < 10 │
│  - Query expiring medicines         │
│  - Query upcoming due dates         │
│  - Display counts and details       │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  User Actions                       │
│  - Navigate to detailed view        │
│  - Take corrective action           │
│  - Reminder auto-resolves when      │
│    condition no longer met          │
└─────────────────────────────────────┘
```

### 7. Backup & Restore Flow

```
┌─────────────────────────────────────┐
│  Backup Creation                    │
│                                     │
│  Manual:                            │
│  - User clicks "Backup"             │
│  - Select save location (SAF)       │
│                                     │
│  Automatic:                         │
│  - WorkManager scheduled job        │
│  - Daily or weekly                  │
│  - Background, silent operation     │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  BackupHelper.createBackup()        │
│                                     │
│  1. Query all tables                │
│     - medicines                     │
│     - sales + sale_items            │
│     - cash_entries                  │
│     - purchases + purchase_items    │
│     - suppliers                     │
│                                     │
│  2. Serialize to JSON               │
│     {                               │
│       version: "1.3.0",             │
│       timestamp: 1234567890,        │
│       medicines: [...],             │
│       sales: [...],                 │
│       ...                           │
│     }                               │
│                                     │
│  3. Exclude tutup_buku (local only) │
│  4. Write to file                   │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  Restore Process                    │
│                                     │
│  1. User selects backup file        │
│  2. Parse and validate JSON         │
│  3. Show preview:                   │
│     - Backup date                   │
│     - Record counts per table       │
│     - Version info                  │
│                                     │
│  4. User confirms                   │
│  5. Begin transaction               │
│     - Clear all existing data       │
│     - Insert backup data            │
│     - Verify counts                 │
│  6. Commit or rollback              │
│                                     │
│  Warning: Replaces ALL data!        │
└─────────────────────────────────────┘
```

**Backup Format** (JSON):
```json
{
  "version": "1.3.0",
  "app": "Apotek Lestari",
  "timestamp": 1704067200000,
  "medicines": [
    {
      "id": 1,
      "name": "Paracetamol",
      "category": "Analgesik",
      "unit": "tablet",
      "buyPrice": 500,
      "sellPrice": 1000,
      "stock": 100
    }
  ],
  "sales": [...],
  "saleItems": [...],
  "cashEntries": [...],
  "purchases": [...],
  "purchaseItems": [...],
  "suppliers": [...]
}
```

## Synchronization Strategy

### Online Mode Architecture

```
┌──────────────────────────────────────────────────┐
│            Local Device                          │
│                                                  │
│  ┌────────────────────────────────────────┐     │
│  │   SQLite/Room Database                 │     │
│  │   (Source of Truth)                    │     │
│  │                                        │     │
│  │   Every write sets:                    │     │
│  │   - updatedAt = now()                  │     │
│  │   - kotor = true (dirty flag)          │     │
│  │                                        │     │
│  │   Deletes set:                         │     │
│  │   - terhapus = true (tombstone)        │     │
│  └────────┬───────────────────────────────┘     │
│           │                                      │
│           ↓                                      │
│  ┌────────────────────────────────────────┐     │
│  │   SyncManager                          │     │
│  │                                        │     │
│  │   Triggers:                            │     │
│  │   1. After any local change (3s delay) │     │
│  │   2. On app start (if signed in)       │     │
│  │   3. Periodic 6-hour background        │     │
│  │   4. Manual sync button                │     │
│  └────────┬───────────────────────────────┘     │
└───────────┼──────────────────────────────────────┘
            │
            │ HTTPS
            ↓
┌───────────▼──────────────────────────────────────┐
│         Firebase Cloud                           │
│                                                  │
│  ┌────────────────────────────────────────┐     │
│  │   Cloud Firestore                      │     │
│  │                                        │     │
│  │   users/{uid}/                         │     │
│  │   ├── medicines/{id}                   │     │
│  │   ├── sales/{id}                       │     │
│  │   ├── saleItems/{id}                   │     │
│  │   ├── cashEntries/{id}                 │     │
│  │   ├── purchases/{id}                   │     │
│  │   ├── purchaseItems/{id}               │     │
│  │   └── suppliers/{id}                   │     │
│  │                                        │     │
│  │   Security Rules:                      │     │
│  │   - Owner-only access                  │     │
│  │   - No cross-user reads                │     │
│  └────────────────────────────────────────┘     │
│                                                  │
│  ┌────────────────────────────────────────┐     │
│  │   Firebase Authentication              │     │
│  │   - Google Sign-In only                │     │
│  │   - Anonymous guest mode               │     │
│  └────────────────────────────────────────┘     │
└──────────────────────────────────────────────────┘
```

### Sync Process Flow

#### Phase 1: Push Local Changes
```
┌─────────────────────────────────────┐
│  Query Local Dirty Records          │
│  WHERE kotor = true                 │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  For each dirty record:             │
│                                     │
│  if (terhapus == true)              │
│    → Upload tombstone to Firestore  │
│    → Keep local for history         │
│  else                               │
│    → Upload data to Firestore       │
│    → Set remoteId if first upload   │
│                                     │
│  On success:                        │
│    → Set kotor = false              │
└──────┬──────────────────────────────┘
       │
       ↓ All local changes pushed
```

#### Phase 2: Pull Remote Changes
```
┌─────────────────────────────────────┐
│  Query Firestore Collections        │
│  users/{uid}/*                      │
└──────┬──────────────────────────────┘
       │
       ↓
┌──────▼──────────────────────────────┐
│  For each remote document:          │
│                                     │
│  Find local record by remoteId      │
│                                     │
│  if (not found locally)             │
│    → Download & insert              │
│                                     │
│  if (found locally)                 │
│    → Apply conflict resolution      │
│       (see Last-Write-Wins below)   │
└──────┬──────────────────────────────┘
       │
       ↓ All remote changes processed
```

### Conflict Resolution: Last-Write-Wins (LWW)

```kotlin
fun mergeRecords(local: Record, remote: Record): Record {
    // Both exist - check timestamps
    return when {
        // Remote is newer - take remote
        remote.updatedAt > local.updatedAt -> remote
        
        // Local is newer - keep local
        local.updatedAt > remote.updatedAt -> local
        
        // Same timestamp - tombstone wins (deletion priority)
        remote.updatedAt == local.updatedAt -> {
            if (remote.terhapus) remote else local
        }
        
        else -> local // Default to local
    }
}
```

**Conflict Scenarios**:

| Scenario | Local State | Remote State | Resolution | Rationale |
|----------|-------------|--------------|------------|-----------|
| Remote newer | Updated 10:00 | Updated 10:05 | Use remote | Latest data wins |
| Local newer | Updated 10:05 | Updated 10:00 | Use local | Latest data wins |
| Both deleted | deleted: true | deleted: true | Keep delete | Consensus |
| Tie + delete | Updated 10:00 | Updated 10:00<br>deleted: true | Use remote | Deletion priority |
| Tie + no delete | Updated 10:00 | Updated 10:00 | Use local | Arbitrary but consistent |

### Sync Timing & Triggers

#### 1. Auto-Sync After Changes
```kotlin
// Debounced - waits 3 seconds after last change
var syncJob: Job? = null

fun onDataChanged() {
    syncJob?.cancel()
    syncJob = scope.launch {
        delay(3000) // Wait for more changes
        syncManager.sync()
    }
}
```

#### 2. Periodic Background Sync
```kotlin
val periodicSync = PeriodicWorkRequestBuilder<SyncWorker>(
    repeatInterval = 6,
    repeatIntervalTimeUnit = TimeUnit.HOURS
)
.setConstraints(
    Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()
)
.build()
```

#### 3. App Start Sync
```kotlin
// On MainActivity onCreate
if (firebaseAuth.currentUser != null) {
    syncManager.syncSilently()
}
```

#### 4. Manual Sync
```kotlin
// User clicks sync button
Button(onClick = { syncManager.syncWithFeedback() }) {
    Icon(Icons.Sync)
    Text(tr("Sinkronkan", "Sync"))
}
```

### Sync Feedback Design

**Quiet by Default**:
- Background syncs are silent (no UI interruption)
- Errors show snackbar notification
- Success shows small floating badge

**User-Initiated Feedback**:
- Manual sync shows loading indicator
- Success: "Synced" badge (3s)
- Failure: Error snackbar with retry option

```kotlin
sealed class SyncState {
    object Idle : SyncState()
    object Syncing : SyncState()
    object Success : SyncState()
    data class Error(val message: String) : SyncState()
}
```

### Data Exclusions

**Not Synced**:
1. **tutup_buku** (closed months) - Local device preference only
2. **Local app settings** - Language, theme, printer selection
3. **Database snapshots** - Pre-migration backups in filesDir

**Reason**: These are device-specific or recovery-only data.

### Firestore Security Rules

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // User data isolation
    match /users/{userId}/{collection}/{docId} {
      // Only owner can read/write their data
      allow read, write: if request.auth != null 
                          && request.auth.uid == userId;
    }
    
    // Deny all other access
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

**Key Properties**:
- Owner-only access (no cross-user reads)
- Requires authentication
- Explicit document path matching
- Fail-secure (deny by default)

### Account Management

#### Sign In
```kotlin
val googleSignInClient = GoogleSignIn.getClient(context, options)
val signInIntent = googleSignInClient.signInIntent
startActivityForResult(signInIntent, RC_SIGN_IN)

// On success
firebaseAuth.signInWithCredential(credential)
syncManager.initialSync() // Pull cloud data
```

#### Sign Out
```kotlin
fun signOut() {
    // Stop sync workers
    WorkManager.getInstance(context).cancelAllWorkByTag("sync")
    
    // Sign out from Firebase
    firebaseAuth.signOut()
    googleSignInClient.signOut()
    
    // Local data remains (offline-first)
}
```

#### Reset All Data
```kotlin
suspend fun resetAllData() {
    // Confirm dialog first
    if (userConfirms()) {
        // 1. Delete Firestore data
        deleteUserFirestoreData(uid)
        
        // 2. Clear local database
        database.clearAllTables()
        
        // 3. Sign out
        signOut()
    }
}
```

**Warning**: Reset is destructive and irreversible. Always confirm with user.

### Offline Behavior

**Fully Functional Offline**:
- All features work without internet
- Changes queued for sync (kotor = true)
- No degraded UX or feature blocking

**On Reconnection**:
- Automatic sync of queued changes
- Conflict resolution if needed
- Silent background operation

**Network Failure Handling**:
```kotlin
try {
    syncToFirestore(record)
} catch (e: FirebaseNetworkException) {
    // Keep kotor = true
    // Will retry on next sync trigger
    Log.d("Sync", "Network unavailable, will retry")
} catch (e: Exception) {
    // Show error to user only if manual sync
    if (isManualSync) {
        showSnackbar("Sync failed: ${e.message}")
    }
}
```

### Multi-Device Scenario

**User with 2 devices**:

```
Device A (Phone)                    Cloud                    Device B (Tablet)
─────────────────                   ─────                    ─────────────────
Add medicine                                                 (Offline)
"Paracetamol"
updatedAt: 10:00
     │
     ↓ Sync (3s later)
                                 Upload to
                                 Firestore
                                 (10:00)
                                     │
                                     ↓ Tablet comes online
                                                             Pull changes
                                                             Medicine appears
                                                             
(Offline)                                                    Edit medicine
                                                             stock: 50
                                                             updatedAt: 10:30
                                                                  │
                                                                  ↓ Sync
                                                             Upload to
                                                             Firestore
Phone comes online                                           (10:30)
     │
     ↓ Sync
Pull changes
Medicine updated
stock: 50 (from tablet)
```

**Result**: Both devices stay in sync via cloud as intermediary. Last change always wins.

### Sync Performance Considerations

**Batch Operations**:
- Group multiple changes in single Firestore batch
- Limit: 500 operations per batch

**Pagination**:
- Initial sync downloads in pages of 100 documents
- Prevents memory overflow on large datasets

**Delta Sync**:
- Only upload kotor (dirty) records
- Only download records updated since last sync

**Indices**:
- Firestore composite indices on userId + updatedAt
- Fast queries for changed records

## Build & Deployment

### CI/CD Pipeline (GitHub Actions)

**Workflow File**: `.github/workflows/main.yml`

```yaml
name: Build APK

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]
  workflow_dispatch:  # Manual trigger

jobs:
  web-check:
    runs-on: ubuntu-latest
    steps:
      - Checkout code
      - Setup Node.js
      - Install dependencies
      - Run TypeScript type check
      - Run tests
      - Build production bundle

  android-test:
    runs-on: ubuntu-latest
    steps:
      - Checkout code
      - Setup JDK 17
      - Run unit tests
      - Upload test results

  android-build-debug:
    runs-on: ubuntu-latest
    steps:
      - Checkout code
      - Setup JDK 17
      - Build debug APK
      - Upload artifact

  android-build-release:
    runs-on: ubuntu-latest
    if: github.event_name == 'workflow_dispatch'
    steps:
      - Checkout code
      - Setup JDK 17
      - Decode keystore from secrets
      - Build signed release APK
      - Upload artifact
```

### Build Variants

#### Debug Build
```bash
cd kotlin-app
./gradlew assembleDebug
```

**Characteristics**:
- Debug symbols included
- No code obfuscation
- Debuggable flag enabled
- Fast build time
- Useful for development and testing

**Output**: `app/build/outputs/apk/debug/app-debug.apk`

#### Release Build
```bash
cd kotlin-app
./gradlew assembleRelease
```

**Characteristics**:
- Code obfuscation with R8
- ProGuard rules applied
- Signed with release keystore
- Optimized and minified
- Production-ready

**Output**: `app/build/outputs/apk/release/app-release.apk`

### Code Signing

**Release Signing Configuration**:

```kotlin
// app/build.gradle.kts
android {
    signingConfigs {
        create("release") {
            storeFile = file(keystoreProperties["storeFile"] as String)
            storePassword = keystoreProperties["storePassword"] as String
            keyAlias = keystoreProperties["keyAlias"] as String
            keyPassword = keystoreProperties["keyPassword"] as String
        }
    }
    
    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
}
```

**Signing Guard**:
```kotlin
// Fail build if release signing not configured
tasks.register("verifyReleaseSigning") {
    doLast {
        val releaseConfig = android.buildTypes.getByName("release")
        require(releaseConfig.signingConfig != null) {
            "Release signing configuration is missing!"
        }
    }
}

tasks.matching { it.name.startsWith("assemble") && it.name.contains("Release") }
    .configureEach { dependsOn("verifyReleaseSigning") }
```

**Prevents**: Accidental release builds with debug signing.

### ProGuard/R8 Configuration

**Key Rules** (`proguard-rules.pro`):

```proguard
# Keep Room entities
-keep class id.apotek.lestari.data.local.** { *; }

# Keep data models for JSON serialization
-keep class id.apotek.lestari.data.Models** { *; }

# Keep Firebase model mappings
-keepclassmembers class id.apotek.lestari.data.** {
    public <init>();
    public <fields>;
}

# Apache POI for Excel
-dontwarn org.apache.poi.**
-keep class org.apache.poi.** { *; }

# Kotlin Coroutines
-keepnames class kotlinx.coroutines.internal.MainDispatcherFactory {}
-keepnames class kotlinx.coroutines.CoroutineExceptionHandler {}
```

### Version Management

**Version Code & Name**:
```kotlin
// app/build.gradle.kts
android {
    defaultConfig {
        applicationId = "id.apotek.lestari"
        versionCode = 13  // Integer, increment each release
        versionName = "1.3.0"  // Semantic versioning
    }
}
```

**Versioning Strategy**:
- **MAJOR**: Breaking changes, incompatible API changes
- **MINOR**: New features, backward-compatible
- **PATCH**: Bug fixes, minor improvements

### Testing

#### Unit Tests (56 tests)
```bash
# Android unit tests
cd kotlin-app
./gradlew testDebugUnitTest

# Web tests
cd web-app
npm test
```

**Test Coverage**:
- Repository business logic
- Sync conflict resolution (SyncLogic.kt)
- Data model validation
- Helper functions (date formatting, calculations)

#### Manual Testing Checklist
- [ ] Sales transaction (Cash, QRIS, Transfer)
- [ ] Stock update and Excel import
- [ ] Cash entry and balance calculation
- [ ] Profit report accuracy
- [ ] Monthly close enforcement
- [ ] Backup and restore
- [ ] Bluetooth receipt printing
- [ ] Cloud sync (if enabled)
- [ ] Offline operation
- [ ] Theme switching
- [ ] Language switching

### Deployment Process

#### 1. Pre-Release Checklist
- [ ] Update version code and name
- [ ] Update CHANGELOG.md
- [ ] Run all tests
- [ ] Test on multiple Android versions
- [ ] Verify ProGuard rules (no crashes)
- [ ] Test migration from previous version
- [ ] Create manual backup before testing restore
- [ ] Verify Firebase config (if applicable)

#### 2. Build Release APK
```bash
# Option A: Local build
cd kotlin-app
./gradlew assembleRelease

# Option B: GitHub Actions
# Go to Actions tab → Build APK → Run workflow
```

#### 3. Verify Signed APK
```bash
# Check signature
jarsigner -verify -verbose -certs app-release.apk

# Expected output:
# jar verified.
# This jar contains entries whose certificate chain is invalid.
```

#### 4. Distribute
- Upload to GitHub Releases
- Or distribute via GitHub Actions artifacts
- Or deploy to internal distribution platform

### Environment Configuration

#### Development Environment
```bash
# No Firebase config needed
# App runs in offline-only mode
# Debug build variant
```

#### Production Environment
```bash
# Add google-services.json to kotlin-app/app/
# Configure Firebase project
# Release build variant with signing
```

### Database Migration Testing

**Before Release**:
```kotlin
@Test
fun testMigration_17_to_18() {
    // Create database at version 17
    val dbV17 = createDatabase("test-db", 17)
    
    // Insert test data
    dbV17.insert(testData)
    
    // Migrate to version 18
    val dbV18 = migrateDatabase(dbV17, 18)
    
    // Verify data integrity
    assertEquals(expectedData, dbV18.query())
}
```

**Production Safety**:
- `DatabaseProvider` creates automatic backup before migration
- Stored in `filesDir/db-snapshots/`
- Keeps 3 most recent backups
- User can restore from manual backup if needed

### Continuous Integration

**On Every Push**:
- TypeScript type checking (web)
- Unit test execution (Android + web)
- Debug APK build
- Test result reporting

**On Manual Trigger** (workflow_dispatch):
- All above checks
- Signed release APK build
- Artifact upload for distribution

**Build Artifacts**:
- `app-debug-apk` - Debug build
- `Apotek Lestari-{version}-Release` - Signed release build
- `test-results` - Unit test reports

### Performance Optimization

#### Build Performance
- **Gradle Daemon**: Enabled by default
- **Parallel Execution**: `org.gradle.parallel=true`
- **Configuration Cache**: Gradle 8.0+
- **Build Cache**: Local and remote caching

#### Runtime Performance
- **R8 Optimization**: Code shrinking and optimization
- **Lazy Loading**: Compose screens loaded on demand
- **Database Indices**: Optimized query performance
- **Image Loading**: Coil with memory/disk cache

### Security Considerations

#### Build Security
- Keystore file never committed to Git
- Secrets stored in GitHub encrypted secrets
- Signing properties loaded from external file
- ProGuard removes debug info from release builds

#### Runtime Security
- Firebase security rules enforce owner-only access
- Local database encrypted on device (Android)
- No hardcoded API keys or credentials
- HTTPS-only network communication

### Troubleshooting

**Build Fails with Signing Error**:
```bash
# Check signing.properties exists
cat kotlin-app/signing.properties

# Verify keystore file path
ls -la /path/to/keystore.jks
```

**R8 Crashes App**:
```bash
# Add keep rules to proguard-rules.pro
-keep class com.example.CrashingClass { *; }

# Debug with mapping file
cd app/build/outputs/mapping/release/
cat mapping.txt
```

**Migration Fails**:
```bash
# Restore from automatic backup
adb pull /data/data/id.apotek.lestari/files/db-snapshots/

# Or use manual backup JSON file
# Settings → Backup & Restore → Restore
```

---

## Summary

This architecture document provides a comprehensive overview of the Apotek Lestari system design, including:

- **System Philosophy**: Offline-first with optional cloud sync
- **Multi-Platform**: Android (primary) and Web (companion)
- **Data Model**: Normalized SQLite schema with 8 tables
- **Business Logic**: Centralized in Repository pattern
- **Synchronization**: Last-write-wins conflict resolution
- **Deployment**: Automated CI/CD via GitHub Actions

For specific implementation details, refer to:
- **Online Mode Setup**: `docs/ONLINE.md`
- **Code Comments**: Inline documentation in source files
- **Changelog**: `CHANGELOG.md`

**Version**: 1.3.0  
**Last Updated**: 2026
