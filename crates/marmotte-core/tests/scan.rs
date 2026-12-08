use marmotte_core::*;
use std::fs;
use std::path::Path;

fn touch(p: &Path, bytes: usize) {
    fs::create_dir_all(p.parent().unwrap()).unwrap();
    fs::write(p, vec![b'x'; bytes]).unwrap();
}

#[test]
fn builtin_rules_parse() {
    let r = Rules::builtin();
    assert!(r.projects.len() > 20);
    assert!(!r.caches.is_empty());
}

#[test]
fn finds_node_modules_and_cargo_target_but_not_lookalikes() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    // A JS project
    touch(&root.join("web/package.json"), 10);
    touch(&root.join("web/node_modules/react/index.js"), 50_000);
    // Nested node_modules inside node_modules must not be reported twice
    touch(&root.join("web/node_modules/a/node_modules/b/x.js"), 50_000);
    // A Rust project
    touch(&root.join("cli/Cargo.toml"), 10);
    touch(&root.join("cli/target/debug/cli"), 100_000);
    // A "target" folder that is not a Cargo target: must be ignored
    touch(&root.join("photos/target/holiday.jpg"), 100_000);
    // A "build" folder with no Gradle/Flutter marker: must be ignored
    touch(&root.join("docs/build/index.html"), 100_000);
    // A venv: recognised by pyvenv.cfg inside it
    touch(&root.join("py/.venv/pyvenv.cfg"), 10);
    touch(&root.join("py/.venv/lib/site.py"), 20_000);
    // A ".venv" without pyvenv.cfg: ignored
    touch(&root.join("other/.venv/notes.txt"), 20_000);

    let rules = Rules::builtin();
    let report = scan_projects(&rules, root, &ScanOptions::default(), |_| {});
    let mut ids: Vec<_> = report.findings.iter().map(|f| f.rule_id.as_str()).collect();
    ids.sort();
    assert_eq!(ids, ["cargo-target", "node_modules", "python-venv"]);
    assert!(report.total_bytes >= 100_000 + 100_000);
}

#[test]
fn csproj_glob_marker() {
    let tmp = tempfile::tempdir().unwrap();
    touch(&tmp.path().join("app/App.csproj"), 10);
    touch(&tmp.path().join("app/bin/Debug/app.dll"), 5_000);
    let report = scan_projects(
        &Rules::builtin(),
        tmp.path(),
        &ScanOptions::default(),
        |_| {},
    );
    assert_eq!(report.findings.len(), 1);
    assert_eq!(report.findings[0].rule_id, "dotnet-bin");
}

#[test]
fn clean_refuses_unknown_folders_and_removes_known_ones() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    touch(&root.join("web/package.json"), 10);
    touch(&root.join("web/node_modules/x.js"), 10);
    touch(&root.join("web/src/main.js"), 10);

    let rules = Rules::builtin();
    let out = clean(
        &rules,
        &[root.join("web/src"), root.join("web/node_modules")],
        CleanMode::Delete,
    );
    assert!(!out[0].ok, "src must be refused");
    assert!(root.join("web/src/main.js").exists());
    assert!(out[1].ok);
    assert!(!root.join("web/node_modules").exists());
}

#[test]
fn duplicate_rule_ids_are_rejected() {
    let src = r#"
        [[project]]
        id = "x"
        name = "x"
        ecosystem = "x"
        dir = "x"
        safety = "safe"
        regenerate = "x"
    "#;
    assert!(Rules::from_sources(&[src, src]).is_err());
}
