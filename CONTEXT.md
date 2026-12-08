# Marmotte : langage du domaine

| Terme | Définition |
|---|---|
| **Projet** | Un dépôt git (ou, à défaut, le dossier juste au-dessus d'une Dépouille). L'unité qu'on endort et réveille |
| **Dépouille** | Un dossier régénérable qu'un outil de dev a laissé dans un Projet (`node_modules`, `target`, `.venv`) |
| **Recette** | La description, en TOML, d'un type de Dépouille : nom du dossier, Témoin, Sûreté, et comment la réveiller |
| **Témoin** | Le fichier qui prouve qu'un dossier est une Dépouille : `package.json` à côté de `node_modules`, `pyvenv.cfg` dans `.venv` |
| **Inactivité** | Le temps depuis le dernier commit ou checkout du Projet (date de `.git/logs/HEAD`), ou depuis la date du dossier s'il n'est pas sous git |
| **Endormir** | Mettre les Dépouilles d'un Projet à la corbeille et noter ses Commandes de réveil dans le Dortoir |
| **Réveiller** | Relancer les Commandes de réveil d'un Projet endormi. Il ne quitte le Dortoir que si toutes réussissent |
| **Commande de réveil** | Une commande et le dossier où la lancer (`pnpm install` à la racine du monorepo), choisie d'après les lockfiles présents |
| **Dortoir** | Le fichier `dortoir.toml`, dans le dossier de données de l'app, qui liste les Projets endormis. Jamais dans les Projets |
| **Cache partagé** | Une Dépouille liée à aucun Projet, à un emplacement connu (`~/Library/Developer/Xcode/DerivedData`). On la vide, on ne l'endort pas |
| **Sûreté** | `safe` (régénérable) ou `caution` (à vérifier) |
