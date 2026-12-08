use marmotte_core::*;
use std::fs;
use std::path::Path;

fn touch(p: &Path, bytes: usize) {
    fs::create_dir_all(p.parent().unwrap()).unwrap();
    fs::write(p, vec![b'x'; bytes]).unwrap();
}

#[test]
fn groups_a_monorepo_under_its_git_root_and_plans_one_install() {
    let tmp = tempfile::tempdir().unwrap();
    let repo = tmp.path().join("mono");
    fs::create_dir_all(repo.join(".git")).unwrap();
    touch(&repo.join("package.json"), 10);
    touch(&repo.join("pnpm-lock.yaml"), 10);
    touch(&repo.join("node_modules/a.js"), 10_000);
    touch(&repo.join("apps/web/package.json"), 10);
    touch(&repo.join("apps/web/node_modules/b.js"), 10_000);
    touch(&repo.join("apps/web/.next/cache/x"), 10_000);

    let rules = Rules::builtin();
    let report = scan_projects(&rules, tmp.path(), &ScanOptions::default(), |_| {});
    let projects = group_projects(&report.findings, tmp.path());
    assert_eq!(projects.len(), 1);
    assert_eq!(projects[0].root, repo);
    assert!(projects[0].is_git);
    assert_eq!(projects[0].findings.len(), 3);

    let plan = wake_plan(&rules, &projects[0]);
    assert_eq!(
        plan,
        vec![WakeCommand {
            cwd: repo.clone(),
            run: "pnpm install".into()
        }],
        "one pnpm install at the root; .next rebuilds itself"
    );
}

#[test]
fn sleep_then_wake_round_trip() {
    let tmp = tempfile::tempdir().unwrap();
    let proj = tmp.path().join("app");
    touch(&proj.join("package.json"), 10);
    touch(&proj.join("node_modules/x.js"), 10_000);

    let rules = Rules::builtin();
    let report = scan_projects(&rules, tmp.path(), &ScanOptions::default(), |_| {});
    let project = &group_projects(&report.findings, tmp.path())[0];

    let store = tmp.path().join("data/burrow.toml");
    let mut burrow = Burrow::load(&store);
    let record = sleep(&rules, &mut burrow, project, CleanMode::Delete).unwrap();
    assert!(!proj.join("node_modules").exists());
    assert!(record.freed_bytes > 0);
    assert_eq!(record.items.len(), 1);
    assert_eq!(record.items[0].label, "node_modules");
    assert_eq!(record.wake[0].run, "npm install");

    // Survives a restart.
    let mut burrow = Burrow::load(&store);
    assert!(burrow.get(&proj).is_some());

    // Swap the real command for one that works offline, then wake.
    burrow.records[0].wake[0].run = "mkdir node_modules && echo awake".into();
    let mut lines = Vec::new();
    wake(&mut burrow, &proj, |l| lines.push(l.to_string())).unwrap();
    assert!(proj.join("node_modules").exists());
    assert!(lines.iter().any(|l| l == "awake"));
    assert!(Burrow::load(&store).get(&proj).is_none());
}

#[test]
fn a_failed_wake_keeps_the_project_asleep() {
    let tmp = tempfile::tempdir().unwrap();
    let store = tmp.path().join("burrow.toml");
    let mut burrow = Burrow::load(&store);
    burrow.records.push(SleepRecord {
        project: tmp.path().to_path_buf(),
        name: "x".into(),
        ecosystems: vec![],
        slept_at: 0,
        freed_bytes: 1,
        removed: vec![],
        wake: vec![WakeCommand {
            cwd: tmp.path().to_path_buf(),
            run: "exit 3".into(),
        }],
        items: vec![],
    });
    assert!(wake(&mut burrow, tmp.path(), |_| {}).is_err());
    assert!(burrow.get(tmp.path()).is_some());
}

#[test]
fn a_worktree_says_which_repository_it_belongs_to() {
    let tmp = tempfile::tempdir().unwrap();
    let repo = tmp.path().join("big-repo");
    fs::create_dir_all(repo.join(".git/worktrees/agent-1")).unwrap();
    let wt = repo.join(".claude/worktrees/agent-1");
    fs::create_dir_all(&wt).unwrap();
    fs::write(
        wt.join(".git"),
        format!(
            "gitdir: {}\n",
            repo.join(".git/worktrees/agent-1").display()
        ),
    )
    .unwrap();
    touch(&wt.join("package.json"), 10);
    touch(&wt.join("node_modules/x.js"), 10_000);

    let rules = Rules::builtin();
    let report = scan_projects(&rules, &wt, &ScanOptions::default(), |_| {});
    let projects = group_projects(&report.findings, &wt);
    assert_eq!(projects[0].root, wt);
    assert_eq!(projects[0].worktree_of.as_deref(), Some("big-repo"));
}
