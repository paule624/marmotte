import { expect, test } from "vitest";
import { autoSleepStep } from "../src/autosleep";

test("announces first, sleeps a day later, forgets projects touched meanwhile", () => {
  const day = 86_400;
  const first = autoSleepStep(["/a", "/b"], {}, 1000);
  expect(first.announce).toEqual(["/a", "/b"]);
  expect(first.sleep).toEqual([]);

  // Six hours later: nothing new.
  const early = autoSleepStep(["/a", "/b"], first.pending, 1000 + day / 4);
  expect(early.announce).toEqual([]);
  expect(early.sleep).toEqual([]);

  // A day later, /b was touched (no longer idle): only /a sleeps, /b is forgotten.
  const later = autoSleepStep(["/a"], early.pending, 1000 + day);
  expect(later.sleep).toEqual(["/a"]);
  expect(later.pending).toEqual({});

  // If /b becomes idle again, it is announced again, not slept at once.
  expect(autoSleepStep(["/b"], later.pending, 1000 + 2 * day).announce).toEqual(["/b"]);
});
