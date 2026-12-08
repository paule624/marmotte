# 0003 : Corbeille par défaut, et le moteur revérifie avant de supprimer

**Statut** : accepté, 2026-12-08

## Contexte

Un outil qui supprime le mauvais dossier perd la confiance de tout le monde, pour toujours.

## Décision

1. **Corbeille par défaut** (crate `trash`, macOS et freedesktop). La suppression définitive est une case à cocher. Sur Android, sans corbeille, elle est définitive.
2. **L'interface envoie la racine d'un Projet, pas des chemins à supprimer** : le moteur re-scanne ce Projet, puis revérifie chaque dossier (vrai dossier, pas un lien symbolique, reconnu par une Recette) juste avant de le supprimer.
3. Le scan ne suit pas les liens symboliques et n'entre ni dans `.git` ni dans `~/Library`.
