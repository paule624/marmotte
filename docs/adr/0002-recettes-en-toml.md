# 0002 : Les Recettes sont des données, pas du code

**Statut** : accepté, 2026-12-08

## Contexte

La valeur d'Exuvia tient à la liste des Dépouilles qu'il reconnaît. Elle doit grandir avec la communauté, sans que chaque contributeur lise du Rust.

## Décision

Chaque Recette est une entrée TOML dans `rules/`, embarquée dans le binaire à la compilation (`include_str!`). Une Recette de projet exige un **Témoin** dès que son nom de dossier est générique (`build`, `target`, `bin`, `vendor`).

## Conséquences

- Ajouter un outil = une PR de quelques lignes, validée par `cargo test`.
- Les Recettes ne peuvent pas encore être chargées depuis l'extérieur à l'exécution. À ajouter si quelqu'un en a besoin (recettes perso dans `~/.config/exuvia`).
