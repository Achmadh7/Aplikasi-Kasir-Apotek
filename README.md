# Apotek Lestari - Pharmacy Management System

[![Build APK](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/actions/workflows/main.yml/badge.svg)](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/actions)
![Version](https://img.shields.io/badge/version-1.3.0-blue.svg)
![Android](https://img.shields.io/badge/platform-Android%208.0%2B-green.svg)
![Kotlin](https://img.shields.io/badge/language-Kotlin-purple.svg)

A comprehensive Android application for pharmacy management, featuring point-of-sale, inventory management, financial tracking, and profit reporting. Built with modern Android development practices using Kotlin and Jetpack Compose.

## Overview

Apotek Lestari is an offline-first pharmacy management system designed for small to medium-sized pharmacies. The application handles daily operations including sales transactions, medicine inventory, cash flow management, and business analytics. All data is stored locally with optional cloud synchronization through Firebase.

## Key Features

- **Point of Sale System** - Complete cashier functionality with multiple payment methods (Cash, QRIS, Transfer)
- **Inventory Management** - Real-time stock tracking with status indicators and Excel import/export
- **Financial Management** - Daily cash tracking, profit reports, and monthly closing
- **Smart Reminders** - Automated alerts for low stock, expiring medicines, and payment due dates
- **Supplier Management** - Track purchase orders and invoices from distributors
- **Data Backup** - Local and cloud backup with scheduled automatic backups
- **Multilingual** - Full Indonesian/English interface support
- **Receipt Printing** - Bluetooth thermal printer support with ESC/POS protocol

## Table of Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Installation](#installation)
- [Technical Stack](#technical-stack)
- [Architecture](#architecture)
- [Configuration](#configuration)
- [FAQ](#faq)
- [License](#license)

## Features

### Sales Management
- **Dashboard** - Real-time overview with daily/monthly metrics including revenue, expenses, balance, and transaction counts
- **Point of Sale** - Intuitive cashier interface with shopping cart, multiple payment methods (Cash, QRIS, Transfer), and automatic change calculation
- **Sales History** - Complete transaction records with daily grouping, invoice details, and receipt sharing
- **Receipt Printing** - Bluetooth thermal printer support and PDF export via Android print framework

### Inventory Control
- **Stock Management** - Real-time inventory tracking with status indicators (Safe/Medium/Low/Out of stock)
- **Excel Integration** - Import/export functionality with template support for bulk operations
- **Smart Reminders** - Automated notifications for low stock, expiring medicines, and pending payments
- **Best Sellers** - Analytics showing top-selling medicines by volume

### Financial Management
- **Cash Tracking** - Daily cash balance with income/expense entries and 7-day flow visualization
- **Profit Reports** - Comprehensive revenue analysis with gross profit, net profit, and margin calculations
- **Excel Reports** - Export detailed sales recaps with daily summaries and per-medicine breakdowns
- **Monthly Closing** - Lock completed months to prevent data modification and generate final reports

### Supplier Management
- **Purchase Orders** - Track invoices from distributors with payment terms and VAT handling
- **Supplier Directory** - Maintain supplier contacts and information for quick reference
- **Payment Tracking** - Monitor due dates and mark invoices as paid

### Data Management
- **Offline-First Architecture** - All data stored locally with full functionality without internet connection
- **Cloud Sync** - Optional Firebase integration for automatic data synchronization across devices
- **Backup & Restore** - Manual and scheduled automatic backups to local storage or cloud services
- **Data Security** - Automatic pre-migration backups to protect against data loss during updates

### User Experience
- **Bilingual Interface** - Complete Indonesian/English language support with instant switching
- **Material Design 3** - Modern, expressive UI following Google's latest design guidelines
- **Dark/Light Themes** - Seamless theme switching for different lighting conditions
- **Offline Operation** - Full functionality without requiring internet connectivity

## Screenshots

<details>
<summary>Click to expand screenshots</summary>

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

### Prerequisites
- Android device running Android 8.0 (API 26) or higher
- Minimum 50 MB of free storage space

### Download Options

#### Option 1: GitHub Releases (Recommended)
1. Navigate to the [Releases](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/releases) page
2. Download the latest APK file
3. Install on your Android device

#### Option 2: Build from Actions
1. Go to the **Actions** tab in this repository
2. Select the **Build APK** workflow
3. Click **Run workflow** on the `main` branch
4. Download the signed release artifact once the build completes
5. Extract and install the APK

### Installation Steps
1. Enable "Install from Unknown Sources" in your device settings if prompted
2. Open the downloaded APK file
3. Follow the installation prompts
4. Launch the application

### First-Time Setup
1. Choose your preferred language (Indonesian/English)
2. Configure your pharmacy information
3. Optionally set up cloud sync with Firebase
4. Begin adding inventory and processing transactions

## Technical Stack

### Core Technologies
| Component | Technology | Version |
|-----------|-----------|---------|
| Language | Kotlin | 2.4.21 |
| UI Framework | Jetpack Compose | BOM 2026.09.00 |
| Design System | Material 3 Expressive | 1.5.0-rc01 |
| Navigation | Navigation Compose | 2.10.2 |
| Database | Room (SQLite) | 2.8.5 |

### Backend & Cloud
| Component | Technology | Version |
|-----------|-----------|---------|
| Authentication | Firebase Auth | BOM 35.2.0 |
| Cloud Database | Cloud Firestore | BOM 35.2.0 |
| Background Tasks | WorkManager | 2.12.0 |

### Additional Libraries
| Component | Purpose | Version |
|-----------|---------|---------|
| Apache POI | Excel import/export | 5.5.1 |
| Android PrintManager | Receipt printing | Built-in |
| ESC/POS | Bluetooth thermal printing | Custom implementation |

### Build Configuration
- **Build Tool**: Android Gradle Plugin 9.5.1
- **Gradle**: 9.6.0
- **Compile SDK**: 37
- **Target SDK**: 36
- **Minimum SDK**: 26 (Android 8.0)

### Testing & CI
- **Unit Tests**: 56 JUnit tests
- **CI/CD**: GitHub Actions
- **Build Variants**: Debug and signed release builds

## Architecture

### Project Structure

```
kotlin-app/
├── app/src/main/java/id/apotek/lestari/
│   ├── MainActivity.kt              # Application shell and navigation
│   ├── ui/
│   │   ├── screens/
│   │   │   ├── BerandaScreen.kt    # Dashboard
│   │   │   ├── KasirScreen.kt      # Point of Sale
│   │   │   ├── StokScreen.kt       # Inventory management
│   │   │   ├── KeuanganScreen.kt   # Financial tracking
│   │   │   ├── LabaScreen.kt       # Profit reports
│   │   │   ├── PengingatScreen.kt  # Reminders
│   │   │   ├── RiwayatScreen.kt    # Sales history
│   │   │   ├── PbfScreen.kt        # Supplier invoices
│   │   │   ├── PemasokScreen.kt    # Supplier directory
│   │   │   └── BackupScreen.kt     # Backup & restore
│   │   ├── theme/
│   │   │   └── Theme.kt            # Material 3 theme
│   │   ├── BluetoothPrinter.kt     # Printer integration
│   │   ├── ReceiptShare.kt         # Receipt sharing
│   │   └── LogoData.kt             # Branding assets
│   └── data/
│       ├── Repository.kt            # Business logic layer
│       ├── Models.kt                # Data models
│       ├── ExcelHelper.kt           # Excel operations
│       ├── BackupHelper.kt          # Backup operations
│       ├── SyncLogic.kt             # Sync engine
│       ├── OnlineSync.kt            # Firebase integration
│       └── local/                   # Room database layer
└── .github/workflows/
    └── main.yml                     # CI/CD pipeline
```

### Design Patterns
- **MVVM Architecture**: Clear separation between UI and business logic
- **Repository Pattern**: Centralized data access layer
- **Offline-First**: Local database as source of truth with optional cloud sync
- **Material Design 3**: Following Google's latest design guidelines with Expressive theme

### Database Schema
- **Version**: 18 (with migration support from previous versions)
- **Storage**: SQLite via Room ORM
- **Features**: Soft deletes, sync timestamps, referential integrity
- **Backup**: Automatic pre-migration backups for data safety

For detailed architecture documentation, see `docs/ARSITEKTUR.md`.

## Configuration

### Firebase Setup (Optional)
To enable cloud synchronization:

1. Create a Firebase project at [Firebase Console](https://console.firebase.google.com/)
2. Add an Android app with package name `id.apotek.lestari`
3. Download `google-services.json` and place it in `kotlin-app/app/`
4. Enable Authentication (Google Sign-In) and Cloud Firestore
5. Deploy the security rules from `firestore.rules`

For detailed setup instructions, see `docs/ONLINE.md`.

### Printer Configuration
1. Pair your Bluetooth thermal printer in Android settings
2. Launch the application and navigate to printer settings
3. Select your printer from the list of paired devices
4. Configure paper size (default: 58mm ESC/POS)

### Language Settings
Switch between Indonesian and English at any time through the settings menu. The interface updates immediately without requiring an app restart.

## Data & Privacy

- **Local Storage**: All operational data is stored locally on the device in an encrypted SQLite database
- **Cloud Sync**: Optional Firebase synchronization mirrors data to your personal Firebase project
- **Data Ownership**: No data is sent to third-party servers; you maintain complete control
- **Backup Protection**: Automatic pre-update backups protect against migration issues
- **Recommended Practice**: Create manual backups before major updates via Settings > Backup & Restore

## FAQ

**Q: Does this application require internet connectivity?**  
A: No. The app is designed to work completely offline. Internet is only required if you choose to enable optional cloud synchronization.

**Q: How do I transfer data to a new device?**  
A: Use the Backup & Restore feature in Settings. Create a backup file on the old device (can be saved to Google Drive), then restore it on the new device. Alternatively, if using cloud sync, sign in with the same account on the new device.

**Q: Is my business data secure?**  
A: Yes. All data is stored locally on your device. If you enable cloud sync, data is stored in your personal Firebase project, not on any third-party servers.

**Q: Can I use any Bluetooth printer?**  
A: The app supports Bluetooth thermal printers using the ESC/POS protocol (58mm paper). Most common pharmacy receipt printers are compatible. Pair the printer in Android settings before using it in the app.

**Q: What Excel format is supported for inventory import?**  
A: Use the Excel template provided in the Stock Management section. The app matches records by medicine name, category, and unit to update existing entries or create new ones.

**Q: Can I modify past transactions?**  
A: Yes, until you perform a monthly close. Once a month is closed, its transactions are locked to maintain financial integrity.

**Q: How do I update the application?**  
A: Download the latest APK and install it. The app automatically creates a backup before applying database migrations to protect your data.

**Q: What timezone does the app use?**  
A: All date/time calculations use Asia/Jakarta (WIB) timezone for consistency in daily and monthly reports.

## Contributing

This project is currently under active development. For bug reports or feature requests, please open an issue on GitHub.

## Documentation

- **Architecture Guide**: `docs/ARSITEKTUR.md` - Detailed system architecture and data flow
- **Online Mode Setup**: `docs/ONLINE.md` - Firebase configuration and cloud sync setup
- **Changelog**: `CHANGELOG.md` - Version history and release notes

## Support

For support or questions:
- Create an issue in the [GitHub repository](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/issues)
- Review existing documentation in the `docs/` directory

## License

Proprietary - Copyright © 2026 Achmad Hidayatullah. All rights reserved.

See [LICENSE](LICENSE) for full terms and conditions.

---

**Version**: 1.3.0  
**Last Updated**: 2026  
**Maintained by**: Achmad Hidayatullah
