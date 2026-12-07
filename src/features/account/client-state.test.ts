import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  APP_KEY_PREFIXES,
  LOCAL_STORAGE_KEYS,
  SESSION_STORAGE_KEYS,
  appKeysToClear,
  clearAppStorage,
  isAppKey,
} from "./client-state.ts";

function memory(entries: Record<string, string>) {
  const store = new Map(Object.entries(entries));
  return {
    store,
    get length() {
      return store.size;
    },
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe("storage keys", () => {
  it("lists every key the app writes today", () => {
    assert.deepEqual(
      [...LOCAL_STORAGE_KEYS].sort(),
      [
        "soothe-dock-width",
        "soothe-settings",
        "soothe-theme",
        "soothespaces:arrival-prompted",
        "soothespaces:bookings",
        "soothespaces:location-pre-prompt-acknowledged",
        "soothespaces:location-prompt-denied",
        "soothespaces:location-prompt-dismissed-until",
      ],
    );
    assert.deepEqual([...SESSION_STORAGE_KEYS], ["soothespaces:location-prompt-shown"]);
  });

  it("every known key also matches an app prefix, so the sweep alone would catch it", () => {
    for (const key of [...LOCAL_STORAGE_KEYS, ...SESSION_STORAGE_KEYS]) {
      assert.ok(isAppKey(key), key);
    }
  });

  it("matches app prefixes and nothing else", () => {
    assert.ok(isAppKey("soothe-onboarding"));
    assert.ok(isAppKey("soothespaces:something-new"));
    assert.ok(isAppKey("sb-abc-auth-token"));
    assert.ok(!isAppKey("theme"));
    assert.ok(!isAppKey("maplibre-tiles"));
    assert.ok(!isAppKey("xsoothe-settings"));
    assert.deepEqual([...APP_KEY_PREFIXES], ["soothe-", "soothespaces:", "sb-"]);
  });
});

describe("appKeysToClear", () => {
  it("includes known keys even when absent, plus present app keys", () => {
    const keys = appKeysToClear(["soothe-new-thing", "other"], ["soothe-settings"]);
    assert.deepEqual(keys.sort(), ["soothe-new-thing", "soothe-settings"]);
  });

  it("removes a known key without an app prefix", () => {
    assert.deepEqual(appKeysToClear(["legacy", "other"], ["legacy"]), ["legacy"]);
  });
});

describe("clearAppStorage", () => {
  it("clears the app's local storage and leaves other keys", () => {
    const local = memory({
      "soothe-settings": '{"theme":"dark"}',
      "soothe-theme": "dark",
      "soothe-dock-width": "400",
      "soothe-onboarded": "true",
      "soothespaces:bookings": "[]",
      "soothespaces:arrival-prompted": "{}",
      "soothespaces:location-prompt-dismissed-until": "1",
      "soothespaces:location-prompt-denied": "true",
      "soothespaces:location-pre-prompt-acknowledged": "true",
      "unrelated-site-key": "keep",
    });
    const removed = clearAppStorage(local, LOCAL_STORAGE_KEYS);
    assert.deepEqual([...local.store.keys()], ["unrelated-site-key"]);
    assert.equal(removed.length, 9);
  });

  it("clears session storage", () => {
    const session = memory({ "soothespaces:location-prompt-shown": "true", other: "x" });
    clearAppStorage(session, SESSION_STORAGE_KEYS);
    assert.deepEqual([...session.store.keys()], ["other"]);
  });

  it("does nothing without storage", () => {
    assert.deepEqual(clearAppStorage(undefined, LOCAL_STORAGE_KEYS), []);
  });

  it("keeps going when a key can't be removed or storage can't be listed", () => {
    const store = new Map([
      ["soothe-settings", "{}"],
      ["soothe-theme", "dark"],
    ]);
    const flaky = {
      get length(): number {
        throw new Error("blocked");
      },
      key: () => null,
      removeItem: (key: string) => {
        if (key === "soothe-settings") throw new Error("nope");
        store.delete(key);
      },
    };
    clearAppStorage(flaky, ["soothe-settings", "soothe-theme"]);
    assert.deepEqual([...store.keys()], ["soothe-settings"]);
  });
});
