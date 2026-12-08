# 0001 : Tauri v2, avec un moteur Rust séparé

**Statut** : accepté, 2026-12-08

## Contexte

Marmotte doit tourner sur macOS, Linux et Android, rester léger (on l'installe pour *libérer* de la place) et accueillir des contributions.

## Décision

- **Tauri v2** pour l'application : un seul code pour desktop et Android, un binaire de quelques Mo contre plus de 100 Mo pour Electron.
- **Le moteur vit dans `crates/marmotte-core`**, une crate Rust sans dépendance à Tauri. Elle se teste seule (`cargo test -p marmotte-core`) et pourra servir une CLI.
- **Interface en React + Vite + TypeScript**, la stack que Paul-Emile connaît. (La treemap `d3-hierarchy` de la v0.1 a été retirée : ADR 0004.)

## Écarté

- **Swift / SwiftUI** : natif et rapide, mais Mac seulement.
- **Electron** : trop lourd pour un nettoyeur de disque.
- **Expo / React Native** : pas de desktop Linux, et pas fait pour parcourir des disques.

## Conséquences et limites d'Android

Android ne ressemble pas à un poste de dev : pas de `node_modules` ni de `~/Library`, et chaque app ne voit que son propre bac à sable. Pour parcourir le stockage partagé (`/storage/emulated/0`), il faut la permission spéciale `MANAGE_EXTERNAL_STORAGE` (« Accès à tous les fichiers »), que le Play Store n'accorde qu'aux gestionnaires de fichiers et assimilés. Les données des autres apps (`/Android/data`) restent invisibles depuis Android 11. Et il n'y a pas de corbeille système : la suppression y est définitive.

Donc sur Android, Marmotte v0.1 est **expérimental** : il scanne le stockage partagé si l'utilisateur accorde la permission (distribution par F-Droid ou APK sur GitHub, pas forcément le Play Store). Les recettes utiles sur téléphone (dossiers de téléchargement, projets Termux) sont à écrire.
