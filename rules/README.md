# Recettes

Chaque fichier `.toml` de ce dossier décrit des **Dépouilles** : ce que les outils de dev laissent sur le disque, qu'on peut régénérer, et comment Marmotte les réveille. C'est la partie la plus simple à enrichir : une PR qui ajoute une recette n'a pas besoin de toucher au Rust ni au front.

Les recettes sont embarquées dans le binaire à la compilation (`crates/marmotte-core/src/rules.rs`).

## Dépouille de projet (`[[project]]`)

Un dossier trouvé **dans un projet**, reconnu par son nom et par un fichier témoin à côté de lui.

```toml
[[project]]
id = "node_modules"            # unique, kebab ou snake case
name = "node_modules"          # affiché dans l'app
ecosystem = "JavaScript"
dir = "node_modules"           # nom exact du dossier
markers = ["package.json"]     # au moins un de ces fichiers dans le dossier parent ("*.csproj" accepté)
inner_markers = []             # ou : au moins un de ces fichiers DANS le dossier (ex. pyvenv.cfg)
safety = "safe"                # safe = régénérable ; caution = peut contenir des choses utiles
wake = [                       # comment réveiller : la première étape dont le fichier `if` existe
  { if = "pnpm-lock.yaml", run = "pnpm install" },   # `if` cherché jusqu'à la racine du projet ;
  { run = "npm install" },                           # la commande tourne là où il est trouvé
]                              # wake = [] : se reconstruit tout seul au prochain build
```

## Cache partagé (`[[cache]]`)

Un dossier à un emplacement connu, par système.

```toml
[[cache]]
id = "xcode-derived-data"
name = "Xcode DerivedData"
ecosystem = "Apple"
paths = ["~/Library/Developer/Xcode/DerivedData"]
os = ["macos"]                 # macos, linux, android, windows ; vide = partout
safety = "safe"
regenerate = "Rebuild dans Xcode"
```

## Règles d'une bonne recette

- Ne cibler que ce qui se **régénère** (build, dépendances, caches). Jamais du code ou des données utilisateur.
- Si un doute existe, `safety = "caution"` : l'app ne la coche pas par défaut.
- Toujours un témoin (`markers` ou `inner_markers`) pour les noms génériques comme `build` ou `target`.
- Ajouter un cas dans `crates/marmotte-core/tests/` si la recette a un piège.
