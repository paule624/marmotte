# 0003 : Corbeille par défaut, et le moteur revérifie avant de supprimer

**Statut** : accepté, 2026-12-08

## Contexte

Un nettoyeur de disque qui supprime le mauvais dossier perd la confiance de tout le monde, pour toujours.

## Décision

1. **Corbeille par défaut** (crate `trash`, macOS et freedesktop). La suppression définitive est une case à cocher explicite. Sur Android, sans corbeille, la suppression est définitive.
2. **L'interface envoie des chemins, le moteur les revérifie** : chaque chemin doit être un vrai dossier (pas un lien symbolique) qu'une Recette reconnaît encore, ou un cache global connu. Sinon, refus.
3. **Présélection prudente** : seulement les Dépouilles `safe` d'un projet inactif depuis 30 jours.
4. Le scan ne suit pas les liens symboliques et n'entre pas dans `.git`.
