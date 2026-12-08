fn main() {
    // Rebuild when the app icons change, so the Dock picks up a new one.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
