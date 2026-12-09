# Marmotte: domain language

| Term | Meaning |
|---|---|
| **Project** | A git repository (or, failing that, the folder right above a Leftover). What you put to sleep and wake up |
| **Leftover** | A folder a dev tool left in a Project that can be regenerated (`node_modules`, `target`, `.venv`) |
| **Recipe** | The TOML description of a kind of Leftover: folder name, Marker, Safety, and how to wake it |
| **Marker** | The file that proves a folder is a Leftover: `package.json` next to `node_modules`, `pyvenv.cfg` inside `.venv` |
| **Inactivity** | Time since the Project's last commit or checkout (date of `.git/logs/HEAD`), or since the folder's own date outside git |
| **Sleep** | Move a Project's Leftovers to the Trash and write its Wake commands to the Burrow |
| **Wake** | Run a sleeping Project's Wake commands. It leaves the Burrow only if they all succeed |
| **Wake command** | A command and the folder to run it in (`pnpm install` at the monorepo root), picked from the lockfiles present |
| **Meadow** | The grid of awake Projects |
| **Burrow** | The sleeping Projects, stored in `burrow.toml` in the app's data folder. Never inside a Project |
| **Duplicate** | A file stored more than once, identical byte for byte. The oldest copy is kept |
| **Protected place** | Where tools install themselves (`~/.nvm`, hidden home folders, `lib/node_modules`): never scanned, never removed |
| **Pantry** | What belongs to no Project: shared caches (`~/Library/Developer/Xcode/DerivedData`), Docker build cache and unused images, Node, Python and Rust versions no project asks for, unavailable iOS simulators. You empty them, you don't put them to sleep |
| **Safety** | `safe` (regenerable) or `caution` (check first) |
