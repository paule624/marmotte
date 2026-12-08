# 0001: Tauri v2, with a separate Rust core

**Status**: accepted, 2026-12-08. The engine part is superseded by [0005](0005-the-engine-is-typescript.md): the engine is now TypeScript.

## Context

Marmotte must run on macOS, Linux and Android, stay small (you install it to *free* space), and welcome contributions.

## Decision

- **Tauri v2** for the app: one codebase for desktop and Android, a binary of a few MB instead of 100+ MB with Electron.
- **The engine lives in `crates/marmotte-core`**, a Rust crate with no Tauri dependency. It is tested on its own (`cargo test -p marmotte-core`) and could power a CLI later.
- **UI in React + Vite + TypeScript.**

## Rejected

- **Swift / SwiftUI**: native and fast, but macOS only.
- **Electron**: too heavy for a disk tool.
- **Expo / React Native**: no Linux desktop, not built for walking disks.

## Consequences, and Android's limits

Android is not a dev machine: no `node_modules`, no `~/Library`, and each app only sees its own sandbox. Walking shared storage (`/storage/emulated/0`) needs the special `MANAGE_EXTERNAL_STORAGE` permission ("All files access"), which Google Play only grants to file managers and similar apps. Other apps' data (`/Android/data`) stays hidden since Android 11. There is no system Trash, so deletion is permanent.

So on Android, Marmotte is **experimental**: it scans shared storage if the user grants the permission (distributed through F-Droid or an APK on GitHub rather than Google Play). Recipes that make sense on a phone (Termux projects) are still to be written.
