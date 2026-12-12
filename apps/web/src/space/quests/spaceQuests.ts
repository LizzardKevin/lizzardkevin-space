import {
  selectExplorationTasks,
  SPACE_EXPLORATION_POOL,
  type SpaceExplorationTaskDef,
} from "./spaceQuestSelection.ts";
import {
  createSpaceQuestSensor,
  type SpaceExplorationEvent,
  type SpaceQuestSensor,
} from "./spaceQuestSensors.ts";
import { formatSpaceResumeLocalDate } from "../spaceDailyResume.ts";

// Keep the current visit across work pages. Reloading restores the day's selection.
export type SpaceExplorationPhase = "disabled" | "active";

export type SpaceExplorationTaskState = Readonly<{
  id: SpaceExplorationTaskDef["id"];
  category: SpaceExplorationTaskDef["category"];
  status: "active" | "done";
}>;

export type SpaceExplorationSnapshot = Readonly<{
  phase: SpaceExplorationPhase;
  tasks: readonly SpaceExplorationTaskState[];
  doneCount: number;
  totalCount: number;
  allDone: boolean;
}>;

type SpaceExplorationListener = () => void;

const EMPTY_SNAPSHOT: SpaceExplorationSnapshot = Object.freeze({
  phase: "disabled",
  tasks: Object.freeze([]),
  doneCount: 0,
  totalCount: 0,
  allDone: false,
});

/** 与 daily resume 同款的同日持久化:记录当天抽中的任务与完成态,刷新后恢复。 */
export const SPACE_EXPLORATION_STORAGE_KEY = "spaceExplorationV1";

type SpaceExplorationRecord = {
  version: 1;
  localDate: string;
  taskIds: string[];
  doneIds: string[];
};

type SpaceExplorationStorage = Pick<Storage, "getItem" | "setItem"> | null | undefined;

function getDefaultStorage(): SpaceExplorationStorage {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readSpaceExplorationRecord(
  storage: SpaceExplorationStorage,
  now = new Date(),
): SpaceExplorationRecord | null {
  try {
    const raw = storage?.getItem(SPACE_EXPLORATION_STORAGE_KEY);
    if (!raw) return null;
    const record = JSON.parse(raw) as Partial<SpaceExplorationRecord>;
    if (record.version !== 1) return null;
    if (record.localDate !== formatSpaceResumeLocalDate(now)) return null;
    if (!Array.isArray(record.taskIds) || !Array.isArray(record.doneIds)) return null;
    const poolIds = new Set<string>(SPACE_EXPLORATION_POOL.map((task) => task.id));
    const taskIds = record.taskIds.filter((id): id is string => typeof id === "string");
    if (taskIds.length !== 4 || new Set(taskIds).size !== 4 || !taskIds.every((id) => poolIds.has(id))) {
      return null;
    }
    const taskIdSet = new Set(taskIds);
    const doneIds = record.doneIds.filter((id): id is string => typeof id === "string" && taskIdSet.has(id));
    return { version: 1, localDate: record.localDate, taskIds, doneIds };
  } catch {
    return null;
  }
}

function writeSpaceExplorationRecord(
  storage: SpaceExplorationStorage,
  tasks: readonly SpaceExplorationTaskState[],
  now = new Date(),
) {
  try {
    const record: SpaceExplorationRecord = {
      version: 1,
      localDate: formatSpaceResumeLocalDate(now),
      taskIds: tasks.map((task) => task.id),
      doneIds: tasks.filter((task) => task.status === "done").map((task) => task.id),
    };
    storage?.setItem(SPACE_EXPLORATION_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // 探索提示的持久化是体验增强;存储失败不应打断 SPACE。
  }
}

export type SpaceExplorationStore = ReturnType<typeof createSpaceExplorationStore>;

export function createSpaceExplorationStore({
  storage = getDefaultStorage(),
}: {
  storage?: SpaceExplorationStorage;
} = {}) {
  let phase: SpaceExplorationPhase = "disabled";
  let tasks: SpaceExplorationTaskState[] = [];
  let sensors = new Map<string, SpaceQuestSensor>();
  let snapshot: SpaceExplorationSnapshot = EMPTY_SNAPSHOT;
  const listeners = new Set<SpaceExplorationListener>();

  function rebuildSnapshot() {
    const doneCount = tasks.filter((task) => task.status === "done").length;
    snapshot = {
      phase,
      tasks: [...tasks],
      doneCount,
      totalCount: tasks.length,
      allDone: tasks.length > 0 && doneCount === tasks.length,
    };
  }

  function emit() {
    rebuildSnapshot();
    for (const listener of listeners) listener();
  }

  function persist() {
    if (phase !== "active" || tasks.length === 0) return;
    writeSpaceExplorationRecord(storage, tasks);
  }

  function activateWith(nextTasks: SpaceExplorationTaskState[]) {
    tasks = nextTasks;
    sensors = new Map(tasks.map((task) => [task.id, createSpaceQuestSensor(task.id)]));
    phase = "active";
  }

  function enterGallery({
    restart = false,
    rng = Math.random,
  }: { restart?: boolean; rng?: () => number } = {}) {
    if (phase === "active" && !restart) return;
    const record = restart ? null : readSpaceExplorationRecord(storage);
    if (record) {
      const doneIds = new Set(record.doneIds);
      const defsById = new Map<string, SpaceExplorationTaskDef>(
        SPACE_EXPLORATION_POOL.map((task) => [task.id, task]),
      );
      activateWith(
        record.taskIds.map((id) => {
          const def = defsById.get(id)!;
          return { id: def.id, category: def.category, status: doneIds.has(id) ? "done" : "active" };
        }),
      );
      emit();
      return;
    }
    const drawn = selectExplorationTasks(SPACE_EXPLORATION_POOL, rng);
    activateWith(drawn.map((task) => ({ id: task.id, category: task.category, status: "active" })));
    emit();
    persist();
  }

  /** 事件入口:完成判定幂等(已完成任务的传感器不再被调用)。 */
  function dispatch(event: SpaceExplorationEvent, nowMs: number) {
    if (phase !== "active") return;
    let changed = false;
    tasks = tasks.map((task) => {
      if (task.status === "done") return task;
      const sensor = sensors.get(task.id);
      if (!sensor) return task;
      if (sensor(event, nowMs)) {
        changed = true;
        return { ...task, status: "done" };
      }
      return task;
    });
    if (changed) {
      emit();
      persist();
    }
  }

  return {
    subscribe(listener: SpaceExplorationListener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState() {
      return snapshot;
    },
    enterGallery,
    dispatch,
  };
}

export const spaceExplorationStore = createSpaceExplorationStore();
