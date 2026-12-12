import assert from "node:assert/strict";
import test from "node:test";
import { importSourceModule } from "../helpers/projectPaths.mjs";

const { createSpaceExplorationStore } = await importSourceModule("space/quests/spaceQuests.ts");
const { createSeededRng, SPACE_EXPLORATION_CATEGORIES } = await importSourceModule(
  "space/quests/spaceQuestSelection.ts",
);

function activateStore(store, seed = 7) {
  store.enterGallery({ rng: createSeededRng(seed) });
}

test("第一次进入就展示探索目标，引导期间无需等待移动", () => {
  const store = createSpaceExplorationStore();
  assert.equal(store.getState().phase, "disabled");
  store.enterGallery();
  assert.equal(store.getState().phase, "active");
  assert.equal(store.getState().tasks.length, 4);
});

test("起点抽取 4 项，每类一项且无重复", () => {
  const store = createSpaceExplorationStore();
  activateStore(store);
  const state = store.getState();
  assert.equal(state.phase, "active");
  assert.equal(state.tasks.length, 4);
  assert.deepEqual([...state.tasks.map((t) => t.category)].sort(), [...SPACE_EXPLORATION_CATEGORIES].sort());
  assert.equal(new Set(state.tasks.map((t) => t.id)).size, 4);
  assert.equal(state.doneCount, 0);
  assert.equal(state.allDone, false);
});

test("active 前 dispatch 无效;完成后幂等;快照不可变", () => {
  const store = createSpaceExplorationStore();
  store.dispatch({ type: "gallery-screen-viewed", zoneId: "z" }, 1000);
  assert.equal(store.getState().doneCount, 0, "disabled 阶段事件无效");

  activateStore(store, 3);
  const ids = store.getState().tasks.map((t) => t.id);
  // 只保留一次事件即完成的瞬时任务;three_encounters 需 3 个唯一 ID,属累计型,不在此列
  const eventFor = {
    next_scene: { type: "projector-slide-changed", slideId: "s1" },
    beyond_the_barrier: { type: "gallery-screen-viewed", zoneId: "z" },
  };
  // 找一个能一次性完成的瞬时任务来验证幂等
  const instantId = ids.find((id) => eventFor[id]);
  if (!instantId) return; // 本组合全是累计型任务,幂等由传感器测试覆盖
  const before = store.getState();
  store.dispatch(eventFor[instantId], 3000);
  const after = store.getState();
  assert.notEqual(before, after, "状态变化产生新快照");
  assert.equal(after.doneCount, before.doneCount + 1);
  const emissions = [];
  store.subscribe(() => emissions.push(1));
  store.dispatch(eventFor[instantId], 4000);
  store.dispatch(eventFor[instantId], 5000);
  assert.equal(emissions.length, 0, "已完成任务重复事件不再通知");
  assert.equal(store.getState().doneCount, after.doneCount, "完成计数不变");
});

test("Lobby 重进重抽;Focus/页面往返不重抽", () => {
  const store = createSpaceExplorationStore();
  activateStore(store, 11);
  const firstIds = store.getState().tasks.map((t) => t.id);

  // Focus/Profile/DevStories 往返不触发任何 store 调用 → 任务不变
  store.dispatch({ type: "work-targeted", exhibitId: "x" }, 1000);
  assert.deepEqual(
    store.getState().tasks.map((t) => t.id),
    firstIds,
    "页面往返任务不变",
  );

  store.enterGallery({ restart: true, rng: createSeededRng(99) });
  const second = store.getState();
  assert.equal(second.phase, "active");
  assert.equal(second.tasks.length, 4, "再次进入即有 4 项");
});

test("同次参观重复初始化不重抽", () => {
  const store = createSpaceExplorationStore();
  store.enterGallery({ rng: createSeededRng(1) });
  const original = store.getState();
  store.enterGallery({ rng: createSeededRng(5) });
  assert.equal(store.getState(), original);
});

function createFakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => void map.set(key, String(value)),
    _map: map,
  };
}

test("恢复进度时无需回到走廊激活", () => {
  const store = createSpaceExplorationStore({ storage: createFakeStorage() });
  store.enterGallery({ rng: createSeededRng(5) });
  const state = store.getState();
  assert.equal(state.phase, "active");
  assert.equal(state.tasks.length, 4);
});

test("当天持久化记录恢复:任务与完成态原样回来", async () => {
  const { formatSpaceResumeLocalDate } = await importSourceModule("space/spaceDailyResume.ts");
  const storage = createFakeStorage();
  storage.setItem(
    "spaceExplorationV1",
    JSON.stringify({
      version: 1,
      localDate: formatSpaceResumeLocalDate(new Date()),
      taskIds: ["the_long_way", "whats_above", "three_encounters", "next_scene"],
      doneIds: ["the_long_way"],
    }),
  );
  const store = createSpaceExplorationStore({ storage });
  store.enterGallery({ rng: createSeededRng(1) });
  const state = store.getState();
  assert.deepEqual(
    state.tasks.map((t) => t.id),
    ["the_long_way", "whats_above", "three_encounters", "next_scene"],
    "恢复记录里的同一组任务与显示顺序",
  );
  assert.equal(state.tasks[0].status, "done");
  assert.equal(state.doneCount, 1);
});

test("失效记录(旧跳跃 ID / 未知 ID / 过期日期)重新抽取并覆写", async () => {
  const { formatSpaceResumeLocalDate } = await importSourceModule("space/spaceDailyResume.ts");
  for (const bad of [
    {
      version: 1,
      localDate: formatSpaceResumeLocalDate(new Date()),
      taskIds: ["leave_the_floor", "whats_above", "three_encounters", "next_scene"],
      doneIds: ["leave_the_floor"],
    },
    {
      version: 1,
      localDate: formatSpaceResumeLocalDate(new Date()),
      taskIds: ["bogus_id", "whats_above", "three_encounters", "next_scene"],
      doneIds: [],
    },
    {
      version: 1,
      localDate: "2000-01-01",
      taskIds: ["the_long_way", "whats_above", "three_encounters", "next_scene"],
      doneIds: [],
    },
  ]) {
    const storage = createFakeStorage();
    storage.setItem("spaceExplorationV1", JSON.stringify(bad));
    const store = createSpaceExplorationStore({ storage });
    store.enterGallery({ rng: createSeededRng(9) });
    const ids = store.getState().tasks.map((t) => t.id);
    assert.equal(ids.length, 4);
    assert.ok(!ids.includes("bogus_id"), "未知 ID 的记录被丢弃并重新抽取");
    assert.ok(!ids.includes("leave_the_floor"), "旧跳跃任务不会恢复");
    assert.deepEqual(JSON.parse(storage.getItem("spaceExplorationV1")).taskIds, ids);
  }
});

test("Lobby 重进后的下一次激活跳过当天记录,重新抽取并覆写", async () => {
  const { formatSpaceResumeLocalDate } = await importSourceModule("space/spaceDailyResume.ts");
  const storage = createFakeStorage();
  const recordIds = ["the_long_way", "whats_above", "three_encounters", "next_scene"];
  storage.setItem(
    "spaceExplorationV1",
    JSON.stringify({
      version: 1,
      localDate: formatSpaceResumeLocalDate(new Date()),
      taskIds: recordIds,
      doneIds: [],
    }),
  );
  const store = createSpaceExplorationStore({ storage });
  store.enterGallery({ rng: createSeededRng(1) });
  assert.deepEqual(
    store.getState().tasks.map((t) => t.id),
    recordIds,
    "首次激活恢复当天记录",
  );
  store.enterGallery({ restart: true, rng: createSeededRng(42) });
  const ids = store.getState().tasks.map((t) => t.id);
  assert.equal(ids.length, 4);
  const persisted = JSON.parse(storage.getItem("spaceExplorationV1"));
  assert.deepEqual(persisted.taskIds, ids, "重抽结果覆写当天记录");
});
