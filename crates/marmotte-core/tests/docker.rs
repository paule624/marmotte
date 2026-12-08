use marmotte_core::docker::*;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

#[test]
fn compose_project_name_follows_docker_compose() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().join("Supa Chess!");
    fs::create_dir_all(&dir).unwrap();
    assert_eq!(compose_project_name(&dir), None, "no compose file");
    fs::write(
        dir.join("compose.yaml"),
        "services:\n  web:\n    build: .\n",
    )
    .unwrap();
    assert_eq!(compose_project_name(&dir).as_deref(), Some("supachess"));
    fs::write(dir.join("compose.yaml"), "name: monto\nservices: {}\n").unwrap();
    assert_eq!(compose_project_name(&dir).as_deref(), Some("monto"));
}

#[test]
fn images_are_matched_by_label_then_by_name() {
    let listed = parse_image_list(
        "abc123def4567\tsupa-chess-server:local\n111111111111\tpostgres:16\n222222222222\tmonto-api:latest\n",
    );
    assert_eq!(listed.len(), 3);
    let inspected = parse_inspect(
        "sha256:abc123def4567890\tsupa-chess\t331000000\nsha256:111111111111aaaa\t\t450000000\nsha256:222222222222bbbb\t<no value>\t160000000\n",
    );
    assert_eq!(
        inspected["abc123def456"],
        ("supa-chess".to_string(), 331_000_000)
    );

    let images: Vec<ListedImage> = listed
        .into_iter()
        .map(|(id, name)| ListedImage {
            compose_label: inspected[&id].0.clone(),
            id,
            name,
        })
        .collect();
    let sizes: HashMap<String, u64> = inspected.iter().map(|(k, v)| (k.clone(), v.1)).collect();
    let named = vec![
        (PathBuf::from("/dev/supa-chess"), "supa-chess".to_string()),
        (PathBuf::from("/dev/monto"), "monto".to_string()),
        (PathBuf::from("/dev/other"), "other".to_string()),
    ];
    let found = group(&named, &images, &sizes);
    assert_eq!(
        found[&PathBuf::from("/dev/supa-chess")].total_bytes,
        331_000_000
    );
    assert_eq!(
        found[&PathBuf::from("/dev/monto")].images[0].name,
        "monto-api:latest",
        "matched by name"
    );
    assert!(!found.contains_key(&PathBuf::from("/dev/other")));
    assert!(
        !found
            .values()
            .any(|f| f.images.iter().any(|i| i.name.starts_with("postgres"))),
        "shared base images are never taken"
    );
}

#[test]
fn system_df_reclaimable_sizes() {
    let items = parse_system_df(
        "Images\t8.5GB (57%)\nContainers\t0B (0%)\nLocal Volumes\t568MB (41%)\nBuild Cache\t5.1GB\n",
    );
    assert_eq!(items.len(), 2);
    assert_eq!(items[0].id, "unused-images");
    assert_eq!(items[0].reclaimable_bytes, 8_500_000_000);
    assert_eq!(items[1].id, "build-cache");
    assert_eq!(parse_human_size("0B"), Some(0));
    assert_eq!(parse_human_size("12.3kB"), Some(12_300));
}
