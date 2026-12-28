// Top-level build file — Apotik Lestari (Kotlin native, no version catalog)
plugins {
    id("com.android.application") version "9.5.3" apply false
    // Sejak AGP 9 Kotlin melekat di AGP (built-in Kotlin): plugin
    // org.jetbrains.kotlin.android tidak lagi dipasang di modul — baris
    // ini hanya mematok versi KGP yang dipakai AGP (di sini 2.4.21,
    // pasangan compileSdk 37).
    // Mode Online (Firebase): plugin google-services HANYA diterapkan di
    // modul app bila file google-services.json ada (lihat app/build).
    id("com.google.gms.google-services") version "4.6.0" apply false
    // Baseline Profile (optimasi startup, 2026-11-15): plugin generator
    // profil; dipakai modul :baseline-profile + modul app.
    id("androidx.baselineprofile") version "1.5.0" apply false
}
