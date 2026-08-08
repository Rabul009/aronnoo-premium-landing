import assert from "node:assert/strict";
import test from "node:test";
import { BoundedTtlCache } from "../../src/lib/cache.server";

test("bounded cache coalesces concurrent reads for the same key", async () => {
  const cache = new BoundedTtlCache<string, number>(60_000, 10);
  let loads = 0;
  let resolveLoad: (value: number) => void = () => undefined;
  const loader = () => {
    loads += 1;
    return new Promise<number>((resolve) => {
      resolveLoad = resolve;
    });
  };

  const first = cache.getOrLoad("catalog", loader, ["catalog"]);
  const second = cache.getOrLoad("catalog", loader, ["catalog"]);
  assert.equal(loads, 1);
  resolveLoad(42);
  assert.deepEqual(await Promise.all([first, second]), [42, 42]);
});

test("tag invalidation prevents an in-flight stale value from being cached", async () => {
  const cache = new BoundedTtlCache<string, number>(60_000, 10);
  let resolveFirst: (value: number) => void = () => undefined;
  const first = cache.getOrLoad(
    "settings",
    () =>
      new Promise<number>((resolve) => {
        resolveFirst = resolve;
      }),
    ["settings"],
  );

  cache.invalidateTag("settings");
  resolveFirst(1);
  assert.equal(await first, 1);

  let freshLoads = 0;
  const fresh = await cache.getOrLoad(
    "settings",
    async () => {
      freshLoads += 1;
      return 2;
    },
    ["settings"],
  );
  assert.equal(fresh, 2);
  assert.equal(freshLoads, 1);
});

test("bounded cache evicts the least recently used entry", async () => {
  const cache = new BoundedTtlCache<string, number>(60_000, 2);
  await cache.getOrLoad("a", async () => 1);
  await cache.getOrLoad("b", async () => 2);
  await cache.getOrLoad("a", async () => 9);
  await cache.getOrLoad("c", async () => 3);

  let reloads = 0;
  assert.equal(
    await cache.getOrLoad("b", async () => {
      reloads += 1;
      return 4;
    }),
    4,
  );
  assert.equal(reloads, 1);
});
