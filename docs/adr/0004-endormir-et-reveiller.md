# 0004 : Endormir et réveiller des Projets, plutôt que nettoyer un disque

**Statut** : accepté, 2026-12-08

## Contexte

La v0.1 s'appelait Exuvia : une treemap sombre des Dépouilles, une sélection, un bouton « Envoyer à la corbeille ». Elle ressemblait trop à Purgatorius (le nettoyeur Gmail qui l'a inspirée) et aux nettoyeurs de disque existants. Paul-Emile voulait un produit à lui.

## Décision

L'unité est le **Projet**, le critère est l'**Inactivité**, et l'action est **réversible** :

- **Endormir** met les Dépouilles du Projet à la corbeille et note ses Commandes de réveil dans le **Dortoir** (`dortoir.toml`, dans le dossier de données de l'app, jamais dans le Projet pour ne rien ajouter à son git).
- **Réveiller** relance ces commandes dans un shell de connexion (`$SHELL -lc`), pour qu'une app lancée depuis le Dock trouve le même PATH que le terminal (nvm, Homebrew, pnpm). La sortie s'affiche en direct. Le Projet quitte le Dortoir seulement si toutes les commandes réussissent.
- Un Projet endormi qui a retrouvé ses Dépouilles (réveillé à la main) quitte le Dortoir au scan suivant.
- Les Caches partagés restent dans un coin de l'app : on les vide, on ne les endort pas.
- Nom : **Marmotte**, qui hiberne. Une mascotte dessinée en code, une interface claire « neige et nuit », plus de treemap.

## Conséquences

- Marmotte exécute des commandes : elles viennent uniquement des Recettes embarquées, jamais de l'interface.
- Un réveil peut échouer (réseau, version de Node) : le Projet reste endormi et l'erreur s'affiche.
