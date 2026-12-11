# Apotek Lestari - Pharmacy Management System

[![Build APK](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/actions/workflows/main.yml/badge.svg)](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/actions)
<<<<<<< HEAD
![Version](https://img.shields.io/badge/version-1.3.0-blue.svg)
![Platform](https://img.shields.io/badge/platform-Android%208.0%2B%20%7C%20Web-green.svg)
![Android](https://img.shields.io/badge/Android-Kotlin-purple.svg)
![Web](https://img.shields.io/badge/Web-React%20%7C%20TypeScript-blue.svg)
=======
![Android](https://img.shields.io/badge/platform-Android%208.0%2B-green.svg)
![Kotlin](https://img.shields.io/badge/language-Kotlin-purple.svg)
>>>>>>> 0d7fe253b39cc83d71685afcc28ecb4bf21a01bc

A comprehensive multi-platform pharmacy management system featuring point-of-sale, inventory management, financial tracking, and profit reporting. Available as an Android application and web-based Progressive Web App (PWA).

## Overview

Apotek Lestari is an **offline-first pharmacy management system** designed for small to medium-sized pharmacies. The system handles daily operations including sales transactions, medicine inventory, cash flow management, and business analytics across multiple platforms:

- **Android Application** - Native mobile app built with Kotlin and Jetpack Compose for on-the-go pharmacy management
- **Web Application** - Progressive Web App (PWA) built with React and TypeScript for desktop/tablet use

All data is stored locally with optional cloud synchronization through Firebase, ensuring seamless data sharing between platforms.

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

- [Platform Overview](#platform-overview)
- [Features](#features)
- [Screenshots](#screenshots)
- [Installation](#installation)
- [Technical Stack](#technical-stack)
- [Architecture](#architecture)
- [Configuration](#configuration)
- [FAQ](#faq)
- [License](#license)

## Platform Overview

### 🤖 Android Application
**Primary Platform** - Full-featured mobile application

- **Technology**: Kotlin + Jetpack Compose
- **Design**: Material 3 Expressive
- **Database**: Room/SQLite (offline-first)
- **Minimum Version**: Android 8.0 (API 26)
- **Special Features**: 
  - Bluetooth thermal printer support
  - Biometric authentication (planned)
  - Native camera integration for barcode scanning
  - Background sync with WorkManager

### 🌐 Web Application
**Companion Platform** - Progressive Web App for desktop/tablet

- **Technology**: React 18 + TypeScript
- **Styling**: Tailwind CSS
- **Database**: IndexedDB (client-side storage)
- **Deployment**: PWA installable on desktop
- **Features**:
  - Responsive design for all screen sizes
  - Offline capability with service workers
  - Shared data model with Android via Firebase
  - Excel export/import matching Android format

### 🔄 Cross-Platform Synchronization
Both platforms share the same data through Firebase Cloud Firestore:
- Real-time sync across devices
- Last-write-wins conflict resolution
- Compatible backup/restore JSON format
- Unified business logic and data model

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

### Android Application

#### Prerequisites
- Android device running Android 8.0 (API 26) or higher
- Minimum 50 MB of free storage space

#### Download Options

**Option 1: GitHub Releases (Recommended)**
1. Navigate to the [Releases](https://github.com/Achmadh7/Aplikasi-Kasir-Apotek/releases) page
2. Download the latest APK file
3. Install on your Android device

**Option 2: Build from Actions**
1. Go to the **Actions** tab in this repository
2. Select the **Build APK** workflow
3. Click **Run workflow** on the `main` branch
4. Download the signed release artifact once the build completes
5. Extract and install the APK

#### Installation Steps
1. Enable "Install from Unknown Sources" in your device settings if prompted
2. Open the downloaded APK file
3. Follow the installation prompts
4. Launch the application

### Web Application

#### Accessing the Web App
The web application can be accessed in two ways:

**Option 1: Hosted Version**
- Visit the hosted URL (if deployed)
- Works in any modern web browser
- Can be installed as PWA for desktop use

**Option 2: Local Development**
```bash
# Clone the repository
git clone https://github.com/Achmadh7/Aplikasi-Kasir-Apotek.git

# Navigate to web app directory
cd Aplikasi-Kasir-Apotek/web-app

# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build
```

#### Browser Requirements
- Chrome 90+, Firefox 88+, Safari 14+, Edge 90+
- JavaScript enabled
- IndexedDB support (available in all modern browsers)

### First-Time Setup (Both Platforms)
1. Choose your preferred language (Indonesian/English)
2. Configure your pharmacy information
3. Optionally set up cloud sync with Firebase
4. Begin adding inventory and processing transactions

## Technical Stack

### Android Platform

#### Core Technologies
| Component | Technology | Version |
|-----------|-----------|---------|
| Language | Kotlin | 2.4.21 |
| UI Framework | Jetpack Compose | BOM 2026.09.00 |
| Design System | Material 3 Expressive | 1.5.0-rc01 |
| Navigation | Navigation Compose | 2.10.2 |
| Database | Room (SQLite) | 2.8.5 |

#### Backend & Cloud
| Component | Technology | Version |
|-----------|-----------|---------|
| Authentication | Firebase Auth | BOM 35.2.0 |
| Cloud Database | Cloud Firestore | BOM 35.2.0 |
| Background Tasks | WorkManager | 2.12.0 |

#### Additional Libraries
| Component | Purpose | Version |
|-----------|---------|---------|
| Apache POI | Excel import/export | 5.5.1 |
| Android PrintManager | Receipt printing | Built-in |
| ESC/POS | Bluetooth thermal printing | Custom implementation |

#### Build Configuration
- **Build Tool**: Android Gradle Plugin 9.5.1
- **Gradle**: 9.6.0
- **Compile SDK**: 37
- **Target SDK**: 36
- **Minimum SDK**: 26 (Android 8.0)

### Web Platform

#### Core Stack
| Component | Technology | Version |
|-----------|-----------|---------|
| Framework | React | 18.3.1 |
| Language | TypeScript | 5.6.3 |
| Build Tool | Vite | 5.4.11 |
| Styling | Tailwind CSS | 3.4.15 |
| Database | IndexedDB | Native Browser API |
| Icons | Lucide React | 0.460.0 |

#### Key Libraries
| Library | Version | Purpose |
|---------|---------|---------|
| Firebase JS SDK | 11.0.2 | Authentication & sync |
| xlsx-js-style | 1.2.0 | Excel import/export |
| React Router | Latest | Client-side routing |
| idb | Latest | IndexedDB wrapper |

#### Build & Development
- **Package Manager**: npm / yarn
- **Dev Server**: Vite (HMR enabled)
- **TypeScript Config**: Strict mode
- **PWA Support**: Service Worker + Manifest

### Shared Technologies

#### Cloud Infrastructure (Optional)
- **Firebase Authentication**: Google Sign-In
- **Cloud Firestore**: NoSQL document database
- **Security Rules**: Owner-only data access patterns
- **Hosting**: Firebase Hosting (for web app)

#### Data Exchange Formats
- **JSON**: Backup/restore format (cross-platform compatible)
- **XLSX**: Excel import/export (Apache POI / xlsx-js-style)
- **ESC/POS**: Thermal printer protocol (Android only)

### Testing & CI
- **Unit Tests**: 56 JUnit tests (Android), Jest (Web)
- **CI/CD**: GitHub Actions
- **Build Variants**: Debug and signed release builds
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

#### Android Application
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

#### Web Application
```
web-app/
├── src/
│   ├── App.tsx                      # Application shell
│   ├── store.tsx                    # State management
│   ├── types.ts                     # Type definitions
│   ├── idb.ts                       # IndexedDB wrapper
│   ├── syncMerge.ts                 # Sync logic (matches Android)
│   ├── firebase.ts                  # Firebase client
│   ├── backup.ts                    # Backup/restore (compatible with Android)
│   ├── excel.ts                     # Excel operations
│   └── components/                  # React components
│       ├── BerandaScreen.tsx        # Dashboard
│       ├── StokScreen.tsx           # Inventory
│       ├── KasirScreen.tsx          # Point of Sale
│       ├── KeuanganScreen.tsx       # Finance
│       ├── LabaScreen.tsx           # Profit reports
│       ├── PbfScreen.tsx            # Invoices & suppliers
│       ├── PengingatScreen.tsx      # Reminders
│       ├── RiwayatScreen.tsx        # Sales history
│       └── BackupAndTutupBukuScreen.tsx  # Backup & monthly close
└── package.json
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
To enable cloud synchronization across Android and Web platforms:

**For Android:**
1. Create a Firebase project at [Firebase Console](https://console.firebase.google.com/)
2. Add an Android app with package name `id.apotek.lestari`
3. Download `google-services.json` and place it in `kotlin-app/app/`
4. Enable Authentication (Google Sign-In) and Cloud Firestore
5. Deploy the security rules from `firestore.rules`

**For Web:**
1. In the same Firebase project, add a Web app
2. Copy the Firebase configuration object
3. Create `.env` file in `web-app/` with your credentials:
   ```
   VITE_FIREBASE_API_KEY=your_api_key
   VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your_project_id
   VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
   VITE_FIREBASE_APP_ID=your_app_id
   ```

For detailed setup instructions, see `docs/ONLINE.md`.

### Printer Configuration (Android Only)
1. Pair your Bluetooth thermal printer in Android settings
2. Launch the application and navigate to printer settings
3. Select your printer from the list of paired devices
4. Configure paper size (default: 58mm ESC/POS)

### Language Settings (Both Platforms)
Switch between Indonesian and English at any time through the settings menu. The interface updates immediately without requiring an app restart.

## Data & Privacy

- **Local Storage**: All operational data is stored locally on the device in an encrypted SQLite database
- **Cloud Sync**: Optional Firebase synchronization mirrors data to your personal Firebase project
- **Data Ownership**: No data is sent to third-party servers; you maintain complete control
- **Backup Protection**: Automatic pre-update backups protect against migration issues
- **Recommended Practice**: Create manual backups before major updates via Settings > Backup & Restore

## FAQ

**Q: Does this application require internet connectivity?**  
A: No. Both Android and Web apps are designed to work completely offline. Internet is only required if you choose to enable optional cloud synchronization between devices.

**Q: What's the difference between Android and Web versions?**  
A: 
| Feature | Android | Web |
|---------|---------|-----|
| Offline Operation | ✅ Full | ✅ Full (with PWA) |
| Cloud Sync | ✅ Yes | ✅ Yes |
| Receipt Printing | ✅ Bluetooth thermal | ⚠️ Browser print only |
| Excel Import/Export | ✅ Yes | ✅ Yes |
| Barcode Scanning | ✅ Native camera | 🔜 Planned |
| Installation | APK install | Browser-based / PWA |
| Best For | Mobile POS | Desktop management |

**Q: Can I use both Android and Web apps together?**  
A: Yes! Enable Firebase sync and both platforms will share the same data in real-time. Changes made on Android appear on Web and vice versa.

**Q: How do I transfer data to a new device?**  
A: Three methods:
1. **Cloud Sync**: Sign in with the same account on the new device
2. **Backup File**: Create backup on old device → restore on new device (works across Android and Web)
3. **Excel Export/Import**: Export inventory as Excel → import on new device

**Q: Is my business data secure?**  
A: Yes. All data is stored locally (SQLite on Android, IndexedDB on Web). If you enable cloud sync, data goes to YOUR personal Firebase project only, not to any third-party servers.

**Q: Can I use any Bluetooth printer?**  
A: The Android app supports Bluetooth thermal printers using the ESC/POS protocol (58mm paper). Most common pharmacy receipt printers are compatible. The Web app uses the browser's standard print dialog.

**Q: What Excel format is supported for inventory import?**  
A: Both platforms use the same Excel template format. Download the template from the Stock Management section. The app matches records by medicine name, category, and unit to update existing entries or create new ones.

**Q: Can I modify past transactions?**  
A: Yes, until you perform a monthly close. Once a month is closed, its transactions are locked to maintain financial integrity.

**Q: How do I update the application?**  
A: 
- **Android**: Download and install the latest APK. The app automatically creates a backup before updating.
- **Web**: The PWA updates automatically when you reload the page.

**Q: What timezone does the app use?**  
A: All date/time calculations use Asia/Jakarta (WIB) timezone for consistency in daily and monthly reports across both platforms.

**Q: Can I access the web app on mobile?**  
A: Yes, the web app is fully responsive and works on mobile browsers. However, for the best mobile experience with Bluetooth printing support, we recommend the native Android app.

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

