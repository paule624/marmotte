# Exuvia : langage du domaine

| Terme | Définition |
|---|---|
| **Dépouille** | Un dossier que des outils de dev ont produit et qu'on peut régénérer (`node_modules`, `target`, un cache). C'est ce qu'Exuvia trouve et propose de supprimer |
| **Recette** | La description, en TOML, d'un type de Dépouille : son nom de dossier, son témoin, sa sûreté, comment la régénérer |
| **Témoin** | Le fichier qui prouve qu'un dossier est bien une Dépouille : `package.json` à côté de `node_modules`, `pyvenv.cfg` dans `.venv` |
| **Dépouille de projet** | Trouvée dans un projet, en parcourant un dossier |
| **Cache global** | À un emplacement connu du système (`~/Library/Developer/Xcode/DerivedData`) |
| **Sûreté** | `safe` (régénérable, présélectionnable) ou `caution` (à vérifier, jamais présélectionnée) |
| **Projet inactif** | Projet dont le dossier n'a pas bougé depuis 30 jours |
