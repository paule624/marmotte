# 0002 : Les Recettes sont des données, pas du code

**Statut** : accepté, 2026-12-08

## Contexte

La valeur de Marmotte tient à ce qu'il reconnaît, et à sa capacité à réveiller ce qu'il a endormi. Cette liste doit grandir avec la communauté, sans que chaque contributeur lise du Rust.

## Décision

Chaque Recette est une entrée TOML dans `rules/`, embarquée dans le binaire à la compilation (`include_str!`). Une Recette de projet :

- exige un **Témoin** dès que son nom de dossier est générique (`build`, `target`, `bin`, `vendor`) ;
- liste ses **étapes de réveil** (`wake`) : la première dont le fichier `if` existe, cherché du dossier de la Dépouille jusqu'à la racine du Projet, est retenue, et sa commande est lancée là où le fichier a été trouvé. Ainsi un monorepo pnpm reçoit un seul `pnpm install`, à sa racine ;
- `wake = []` veut dire « se reconstruit au prochain build » (`.next`, `target`).

## Conséquences

- Ajouter un outil = une PR de quelques lignes, validée par `cargo test`.
- Les Recettes ne se chargent pas encore depuis l'extérieur (`~/.config/marmotte`). À ajouter si quelqu'un en a besoin.
