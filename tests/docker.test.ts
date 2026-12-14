import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { composeProject, group, parseHumanSize, parseImageList, parseInspect, parseSystemDf } from "../src/core/docker";
import { sandbox } from "./helpers";

test("compose project name follows Docker Compose", async () => {
  const { root, sys } = sandbox();
  const dir = join(root, "Supa Chess!");
  mkdirSync(dir);
  expect(await composeProject(sys, dir)).toBeNull();
  writeFileSync(join(dir, "compose.yaml"), "services:\n  web:\n    build: .\n");
  expect(await composeProject(sys, dir)).toBe("supachess");
  writeFileSync(join(dir, "compose.yaml"), "name: shop\nservices: {}\n");
  expect(await composeProject(sys, dir)).toBe("shop");
});

test("images are matched by label, then by name", () => {
  const listed = parseImageList("abc123def4567\tchess-club-server:local\n111111111111\tpostgres:16\n222222222222\tshop-api:latest\n");
  expect(listed).toHaveLength(3);
  const inspected = parseInspect(
    "sha256:abc123def4567890\tchess-club\t331000000\nsha256:111111111111aaaa\t\t450000000\nsha256:222222222222bbbb\t<no value>\t160000000\n",
  );
  expect(inspected.get("abc123def456")).toEqual(["chess-club", 331_000_000]);

  const images = listed.map(([id, name]) => ({ id, name, composeLabel: inspected.get(id)![0] }));
  const sizes = new Map([...inspected].map(([id, [, s]]) => [id, s]));
  const found = group(
    [["/dev/chess-club", "chess-club"], ["/dev/shop", "shop"], ["/dev/other", "other"]],
    images,
    sizes,
  );
  expect(found.get("/dev/chess-club")?.totalBytes).toBe(331_000_000);
  expect(found.get("/dev/shop")?.images[0].name).toBe("shop-api:latest");
  expect(found.has("/dev/other")).toBe(false);
  // Shared base images are never taken.
  expect([...found.values()].some((f) => f.images.some((i) => i.name.startsWith("postgres")))).toBe(false);
});

test("docker system df reclaimable sizes", () => {
  const items = parseSystemDf("Images\t8.5GB (57%)\nContainers\t0B (0%)\nLocal Volumes\t568MB (41%)\nBuild Cache\t5.1GB\n");
  expect(items).toEqual([
    { id: "unused-images", reclaimableBytes: 8_500_000_000 },
    { id: "build-cache", reclaimableBytes: 5_100_000_000 },
  ]);
  expect(parseHumanSize("0B")).toBe(0);
  expect(parseHumanSize("12.3kB")).toBe(12_300);
});
