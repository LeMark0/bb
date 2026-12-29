import { HttpError } from "@get-bb/plugin/server";
import {
  createFakePluginHost,
  makeThreadResponse,
  startPlugin,
} from "@get-bb/plugin/testing";
import { describe, expect, it, vi } from "vitest";
import { createStore } from "../api";
import { refreshedTags } from "../test-services";
import plugin from "../server";
import type { Comment, Project, Task } from "../db";
import { rpc } from "../shared/contract";
import { buildSeedPrompt } from ".";
import {
  commentsTag,
  taskChangedTags,
  threadsChangedTags,
} from "../shared/tags";

function createTestPreset(
  store: ReturnType<typeof createStore>,
  overrides: Partial<{
    environmentKind: "project-default" | "new-worktree";
    baseBranch: string | null;
    machineId: string | null;
  }> = {},
) {
  return store.tasks.createPreset({
    name: "Test worker",
    providerId: "claude-code",
    modelId: "claude-sonnet-5",
    reasoningLevel: "high",
    serviceTier: "fast",
    permissionMode: "full",
    environmentKind: overrides.environmentKind ?? "project-default",
    baseBranch: overrides.baseBranch ?? null,
    machineId: overrides.machineId ?? null,
    instructions: "",
    builtin: false,
  });
}

describe("task delegation", () => {
  it("spawns from a preset, attaches the thread, advances status, comments, and invalidates", async () => {
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: {
        threads: {
          spawn: async () => ({ id: "thr_delegated" }),
        },
      },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Tasks plugin",
      prefix: "TASK",
      color: "blue",
      linkedBbProjectId: "proj_bb",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "Implement delegation",
      description: "Build the core agent loop.",
      status: "todo",
    });
    await startPlugin(plugin, { bb });
    const preset = createTestPreset(store);

    const result = rpc.delegate.output.parse(
      await harness.callRpc("delegate", {
        taskId: task.id,
        presetId: preset.id,
        extraInstructions: "Run the focused tests before reporting back.",
      }),
    );

    expect(result).toEqual({ threadId: "thr_delegated" });
    expect(harness.sdk.callsTo("threads.spawn")).toEqual([
      [
        expect.objectContaining({
          projectId: "proj_bb",
          environment: { type: "project-default" },
          providerId: "claude-code",
          model: "claude-sonnet-5",
          reasoningLevel: "high",
          serviceTier: "fast",
          permissionMode: "full",
          title: "TASK-1 · Implement delegation",
          prompt: expect.stringContaining(
            "Run the focused tests before reporting back.",
          ),
          origin: "plugin",
          originPluginId: "tasks",
          pluginMetadata: { presetId: preset.id },
        }),
      ],
    ]);
    expect(store.tasks.listTaskThreads(task.id)).toEqual([
      expect.objectContaining({
        taskId: task.id,
        threadId: "thr_delegated",
        presetName: "Test worker",
        title: "TASK-1 · Implement delegation",
        liveStatus: "starting",
      }),
    ]);
    expect(store.tasks.getTask(task.id)?.status).toBe("in_progress");
    expect(store.tasks.listComments(task.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "system",
          authorName: "Tasks",
          presetName: "Test worker",
          threadId: "thr_delegated",
          body: "Status changed to In Progress · dispatched to Test worker",
        }),
        expect.objectContaining({
          kind: "system",
          authorName: "Tasks",
          presetName: "Test worker",
          threadId: "thr_delegated",
          body: "Dispatched to Test worker",
        }),
      ]),
    );
    expect(refreshedTags(harness)).toEqual([
      threadsChangedTags(task.id),
      taskChangedTags({ id: task.id, projectId: project.id }),
      [commentsTag(task.id)],
    ]);

    await harness.dispose();
  });

  it("applies a delegated thread's transition that fires before spawn returns", async () => {
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: {
        threads: {
          spawn: async () => {
            const thread = makeThreadResponse({
              id: "thr_fast",
              status: "active",
              createdAt: Date.now(),
            });
            void harness.emitThreadEvent("thread.active", { thread });
            await new Promise((resolve) => setImmediate(resolve));
            return thread;
          },
        },
      },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Fast delegation",
      prefix: "FAST",
      color: "blue",
      linkedBbProjectId: "proj_bb",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "Transition during spawn",
    });
    await startPlugin(plugin, { bb });
    const preset = createTestPreset(store);

    await harness.callRpc("delegate", {
      taskId: task.id,
      presetId: preset.id,
    });

    await expect
      .poll(() => store.tasks.listTaskThreads(task.id))
      .toEqual([
        expect.objectContaining({
          threadId: "thr_fast",
          liveStatus: "working",
        }),
      ]);

    await harness.dispose();
  });

  it("bounds delegated thread titles by display width", async () => {
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: {
        threads: {
          spawn: async () => ({ id: "thr_wide_title" }),
        },
      },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Tasks plugin",
      prefix: "TASK",
      color: "blue",
      linkedBbProjectId: "proj_bb",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "调".repeat(100),
    });
    await startPlugin(plugin, { bb });
    const preset = createTestPreset(store);

    await harness.callRpc("delegate", {
      taskId: task.id,
      presetId: preset.id,
    });

    const title = `TASK-1 · ${"调".repeat(55)}`;
    expect(harness.sdk.callsTo("threads.spawn")).toEqual([
      [expect.objectContaining({ title })],
    ]);

    await harness.dispose();
  });

  it("spawns a new worktree from the configured branch on the configured machine", async () => {
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: {
        threads: {
          spawn: async () => ({ id: "thr_worktree" }),
        },
      },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Worktree delegation",
      prefix: "WT",
      color: "blue",
      linkedBbProjectId: "proj_demo",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "Use a fresh checkout",
    });
    await startPlugin(plugin, { bb });
    const preset = createTestPreset(store, {
      environmentKind: "new-worktree",
      baseBranch: "release/next",
      machineId: "host_remote",
    });

    await harness.callRpc("delegate", {
      taskId: task.id,
      presetId: preset.id,
    });

    expect(harness.sdk.callsTo("threads.spawn")).toEqual([
      [
        expect.objectContaining({
          environment: {
            type: "host",
            hostId: "host_remote",
            workspace: {
              type: "managed-worktree",
              baseBranch: { kind: "named", name: "release/next" },
            },
          },
        }),
      ],
    ]);
    expect(harness.sdk.callsTo("system.config")).toEqual([]);

    await harness.dispose();
  });

  it("resolves the default machine and default branch for a worktree preset", async () => {
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: {
        system: {
          config: async () => ({ primaryHostId: "host_primary" }),
        },
        threads: {
          spawn: async () => ({ id: "thr_default_worktree" }),
        },
      },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Default worktree target",
      prefix: "DWT",
      color: "blue",
      linkedBbProjectId: "proj_demo",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "Use default worktree target",
    });
    await startPlugin(plugin, { bb });
    const preset = createTestPreset(store, {
      environmentKind: "new-worktree",
    });

    await harness.callRpc("delegate", {
      taskId: task.id,
      presetId: preset.id,
    });

    expect(harness.sdk.callsTo("system.config")).toHaveLength(1);
    expect(harness.sdk.callsTo("threads.spawn")).toEqual([
      [
        expect.objectContaining({
          environment: {
            type: "host",
            hostId: "host_primary",
            workspace: {
              type: "managed-worktree",
              baseBranch: { kind: "default" },
            },
          },
        }),
      ],
    ]);

    await harness.dispose();
  });

  it("maps a rejected worktree target to a friendly typed delegation error", async () => {
    const spawnError = new HttpError({
      status: 404,
      code: "host_not_found",
      message: "Host not found",
      body: null,
    });
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: {
        threads: {
          spawn: async () => {
            throw spawnError;
          },
        },
      },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Invalid target",
      prefix: "BAD",
      color: "blue",
      linkedBbProjectId: "proj_demo",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "Reject bad machine",
    });
    await startPlugin(plugin, { bb });
    const preset = createTestPreset(store, {
      environmentKind: "new-worktree",
      baseBranch: "missing-branch",
      machineId: "host_missing",
    });

    await expect(
      harness.callRpc("delegate", {
        taskId: task.id,
        presetId: preset.id,
      }),
    ).rejects.toMatchObject({
      code: "handler_error",
      message:
        "Could not create a worktree on host_missing from missing-branch: Host not found",
    });

    await harness.dispose();
  });

  it("self-attaches an existing thread through taskThreadsAttach", async () => {
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: {
        threads: {
          get: async () => ({
            id: "thr_existing",
            title: "𠮷".repeat(100),
            titleFallback: null,
            status: "active",
          }),
        },
      },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Manual",
      prefix: "MAN",
      color: "blue",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "Attach current worker",
    });
    await startPlugin(plugin, { bb });

    await expect(
      harness.callRpc("taskThreadsAttach", {
        taskId: task.id,
        threadId: "thr_existing",
      }),
    ).resolves.toEqual({ threadId: "thr_existing", isMain: false });
    expect(harness.sdk.callsTo("threads.get")).toEqual([
      [expect.objectContaining({ threadId: "thr_existing" })],
    ]);
    expect(store.tasks.listTaskThreads(task.id)).toEqual([
      expect.objectContaining({
        threadId: "thr_existing",
        presetName: "Attached",
        title: "𠮷".repeat(60),
        liveStatus: "working",
      }),
    ]);
    expect(refreshedTags(harness)).toEqual([
      threadsChangedTags(task.id),
      taskChangedTags({ id: task.id, projectId: project.id }),
    ]);

    await harness.dispose();
  });
});

describe("task thread detach", () => {
  it("detaches an attached thread through taskThreadsDetach and invalidates", async () => {
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: {
        threads: {
          get: async ({ threadId }: { threadId: string }) => ({
            id: threadId,
            title: `Worker ${threadId}`,
            titleFallback: null,
            status: threadId === "thr_dead" ? "error" : "idle",
          }),
        },
      },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Manual",
      prefix: "MAN",
      color: "blue",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "Respawned work",
    });
    const otherTask = store.tasks.createTask({
      projectId: project.id,
      title: "Other work",
    });
    await startPlugin(plugin, { bb });

    await harness.callRpc("taskThreadsAttach", {
      taskId: task.id,
      threadId: "thr_dead",
    });
    await harness.callRpc("taskThreadsAttach", {
      taskId: task.id,
      threadId: "thr_live",
    });
    await harness.callRpc("taskThreadsAttach", {
      taskId: otherTask.id,
      threadId: "thr_dead",
    });
    harness.experimental_rpcInvalidations.length = 0;

    await expect(
      harness.callRpc("taskThreadsDetach", {
        taskId: task.id,
        threadId: "thr_dead",
      }),
    ).resolves.toEqual({ threadId: "thr_dead", wasMain: false });

    expect(
      store.tasks.listTaskThreads(task.id).map((thread) => thread.threadId),
    ).toEqual(["thr_live"]);
    expect(
      store.tasks
        .listTaskThreads(otherTask.id)
        .map((thread) => thread.threadId),
    ).toEqual(["thr_dead"]);
    expect(refreshedTags(harness)).toEqual([
      threadsChangedTags(task.id),
      taskChangedTags({ id: task.id, projectId: project.id }),
    ]);

    await expect(
      harness.callRpc("taskThreadsDetach", {
        taskId: task.id,
        threadId: "thr_dead",
      }),
    ).rejects.toThrow(`Thread thr_dead is not attached to ${task.key}`);

    await harness.dispose();
  });
});

async function mainThreadFixture(
  spawnDelayMs: (call: number) => number = () => 0,
) {
  let spawned = 0;
  const host = createFakePluginHost({
    pluginId: "tasks",
    sdk: {
      threads: {
        spawn: async () => {
          const call = ++spawned;
          await new Promise((resolve) =>
            setTimeout(resolve, spawnDelayMs(call)),
          );
          return { id: `thr_dispatch${call}` };
        },
        get: async ({ threadId }: { threadId: string }) =>
          makeThreadResponse({ id: threadId, status: "idle" }),
      },
    },
  });
  const store = createStore(host.bb.storage.database());
  const project = store.tasks.createProject({
    name: "Main",
    prefix: "MAIN",
    color: "blue",
    linkedBbProjectId: "proj_bb",
  });
  const task = store.tasks.createTask({
    projectId: project.id,
    title: "Find the manager",
  });
  await startPlugin(plugin, { bb: host.bb });
  const preset = createTestPreset(store);
  const mainThreadIds = () =>
    store.tasks
      .listTaskThreads(task.id)
      .filter((thread) => thread.isMain)
      .map((thread) => thread.threadId);
  return { ...host, store, task, preset, mainThreadIds };
}

describe("what bb holds for the main thread", () => {
  it("reads the thread from bb each time, and tells a missing thread from a failed read", async () => {
    const get = vi.fn(async () =>
      makeThreadResponse({ id: "thr_old", title: "Before" }),
    );
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: { threads: { get } },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Main",
      prefix: "MAIN",
      color: "blue",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "Find the manager",
    });
    await startPlugin(plugin, { bb });
    const read = () => harness.callRpc("mainThread", { taskId: task.id });

    await expect(read()).resolves.toEqual({ main: null });
    expect(get).not.toHaveBeenCalled();
    await harness.callRpc("taskThreadsAttach", {
      taskId: task.id,
      threadId: "thr_old",
      main: true,
    });

    const thread = { id: "thr_old", titleFallback: "First words" };
    get.mockResolvedValueOnce(
      makeThreadResponse({
        ...thread,
        title: "After",
        archivedAt: 8,
      }),
    );
    await expect(read()).resolves.toEqual({
      main: {
        threadId: "thr_old",
        thread: {
          title: "After",
          isArchived: true,
          isHidden: false,
        },
      },
    });
    get.mockResolvedValueOnce(
      makeThreadResponse({
        ...thread,
        title: null,
        visibility: "hidden",
      }),
    );
    await expect(read()).resolves.toEqual({
      main: {
        threadId: "thr_old",
        thread: {
          title: "First words",
          isArchived: false,
          isHidden: true,
        },
      },
    });

    const missing = { main: { threadId: "thr_old", thread: null } };
    get.mockResolvedValueOnce(makeThreadResponse({ ...thread, deletedAt: 9 }));
    await expect(read()).resolves.toEqual(missing);
    get.mockRejectedValueOnce(
      new HttpError({
        status: 404,
        code: "thread_not_found",
        message: "Thread not found",
        body: null,
      }),
    );
    await expect(read()).resolves.toEqual(missing);
    get.mockRejectedValueOnce(new Error("offline"));
    await expect(read()).rejects.toThrow("offline");
    await harness.dispose();
  });
});

describe("following bb's main thread", () => {
  it("reads again when the main thread's shown details change, and only then", async () => {
    interface Subscription {
      event: string;
      callback(event: {
        type: "changed";
        entity: "thread";
        id: string;
        changes: string[];
      }): void;
    }
    const subscriptions = new Set<Subscription>();
    const { bb, harness } = createFakePluginHost({
      pluginId: "tasks",
      sdk: {
        subscribe: (subscription) => {
          const added = subscription as unknown as Subscription;
          subscriptions.add(added);
          return () => subscriptions.delete(added);
        },
      },
    });
    const store = createStore(bb.storage.database());
    const project = store.tasks.createProject({
      name: "Main",
      prefix: "MAIN",
      color: "blue",
    });
    const task = store.tasks.createTask({
      projectId: project.id,
      title: "Find the manager",
    });
    for (const threadId of ["thr_main", "thr_other"])
      store.tasks.upsertTaskThread({
        taskId: task.id,
        threadId,
        presetName: "Attached",
        title: threadId,
        liveStatus: "idle",
      });
    store.tasks.setMainTaskThread(task.id, "thr_main");
    await startPlugin(plugin, { bb });
    const rereads = async (id: string, change: string) => {
      const before = harness.experimental_rpcInvalidations.length;
      for (const { event, callback } of [...subscriptions])
        if (event === "thread:changed")
          callback({
            type: "changed",
            entity: "thread",
            id,
            changes: [change],
          });
      await Promise.resolve();
      return harness.experimental_rpcInvalidations.length - before;
    };

    expect(await rereads("thr_main", "title-changed")).toBe(0);
    const stop = harness.experimental_watchRpc("mainThread", {
      input: { taskId: task.id },
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(await rereads("thr_main", "title-changed")).toBe(1);
    expect(await rereads("thr_main", "archived-changed")).toBe(1);
    expect(await rereads("thr_main", "thread-deleted")).toBe(1);
    expect(await rereads("thr_main", "status-changed")).toBe(0);
    expect(await rereads("thr_other", "title-changed")).toBe(0);

    store.tasks.setMainTaskThread(task.id, "thr_other");
    expect(await rereads("thr_main", "title-changed")).toBe(0);
    expect(await rereads("thr_other", "title-changed")).toBe(1);

    stop();
    expect(await rereads("thr_other", "title-changed")).toBe(0);
    await harness.dispose();
  });
});

describe("task main thread", () => {
  it("marks only the first dispatch to a task without threads as main", async () => {
    const { harness, store, task, preset, mainThreadIds } =
      await mainThreadFixture();

    await harness.callRpc("delegate", { taskId: task.id, presetId: preset.id });
    await harness.callRpc("delegate", { taskId: task.id, presetId: preset.id });

    expect(
      store.tasks.listTaskThreads(task.id).map((thread) => ({
        threadId: thread.threadId,
        isMain: thread.isMain,
      })),
    ).toEqual([
      { threadId: "thr_dispatch1", isMain: true },
      { threadId: "thr_dispatch2", isMain: false },
    ]);
    expect(mainThreadIds()).toEqual(["thr_dispatch1"]);

    await harness.dispose();
  });

  it("leaves a dispatch unmarked when the task already has attached threads", async () => {
    const { harness, task, preset, mainThreadIds } = await mainThreadFixture();
    await harness.callRpc("taskThreadsAttach", {
      taskId: task.id,
      threadId: "thr_legacy",
    });

    await harness.callRpc("delegate", { taskId: task.id, presetId: preset.id });

    expect(mainThreadIds()).toEqual([]);

    await harness.dispose();
  });

  it("marks the thread attached first when two dispatches race", async () => {
    const { harness, task, preset, mainThreadIds } = await mainThreadFixture(
      (call) => (call === 1 ? 20 : 0),
    );

    await Promise.all([
      harness.callRpc("delegate", { taskId: task.id, presetId: preset.id }),
      harness.callRpc("delegate", { taskId: task.id, presetId: preset.id }),
    ]);

    expect(mainThreadIds()).toEqual(["thr_dispatch2"]);

    await harness.dispose();
  });

  it("reassigns, clears, and refuses unattached main threads without touching attachment data", async () => {
    const { harness, store, task, mainThreadIds } = await mainThreadFixture();
    await harness.callRpc("taskThreadsAttach", {
      taskId: task.id,
      threadId: "thr_first",
    });
    await harness.callRpc("taskThreadsAttach", {
      taskId: task.id,
      threadId: "thr_second",
    });
    const attachedBefore = store.tasks
      .listTaskThreads(task.id)
      .map(({ threadId, presetName, title, liveStatus, attachedAt }) => ({
        threadId,
        presetName,
        title,
        liveStatus,
        attachedAt,
      }));
    harness.experimental_rpcInvalidations.length = 0;

    await expect(
      harness.callRpc("taskThreadsSetMain", {
        taskId: task.id,
        threadId: "thr_first",
      }),
    ).resolves.toEqual({ mainThreadId: "thr_first" });
    await harness.callRpc("taskThreadsSetMain", {
      taskId: task.id,
      threadId: "thr_second",
    });
    expect(mainThreadIds()).toEqual(["thr_second"]);
    expect(refreshedTags(harness)).toContainEqual(threadsChangedTags(task.id));

    await expect(
      harness.callRpc("taskThreadsSetMain", {
        taskId: task.id,
        threadId: "thr_stranger",
      }),
    ).rejects.toThrow(`Thread thr_stranger is not attached to ${task.key}`);
    expect(mainThreadIds()).toEqual(["thr_second"]);

    await expect(
      harness.callRpc("taskThreadsSetMain", {
        taskId: task.id,
        threadId: null,
      }),
    ).resolves.toEqual({ mainThreadId: null });
    expect(mainThreadIds()).toEqual([]);
    expect(
      store.tasks
        .listTaskThreads(task.id)
        .map(({ threadId, presetName, title, liveStatus, attachedAt }) => ({
          threadId,
          presetName,
          title,
          liveStatus,
          attachedAt,
        })),
    ).toEqual(attachedBefore);

    await harness.dispose();
  });

  it("attaches as main on request and leaves plain attaches unmarked", async () => {
    const { harness, task, mainThreadIds } = await mainThreadFixture();
    await harness.callRpc("taskThreadsAttach", {
      taskId: task.id,
      threadId: "thr_worker",
    });
    expect(mainThreadIds()).toEqual([]);

    await expect(
      harness.callRpc("taskThreadsAttach", {
        taskId: task.id,
        threadId: "thr_replacement",
        main: true,
      }),
    ).resolves.toEqual({ threadId: "thr_replacement", isMain: true });
    await harness.callRpc("taskThreadsAttach", {
      taskId: task.id,
      threadId: "thr_replacement",
    });

    expect(mainThreadIds()).toEqual(["thr_replacement"]);

    await harness.dispose();
  });

  it("detaching the main thread leaves the task without a main thread", async () => {
    const { harness, task, preset, mainThreadIds } = await mainThreadFixture();
    await harness.callRpc("delegate", { taskId: task.id, presetId: preset.id });
    await harness.callRpc("delegate", { taskId: task.id, presetId: preset.id });

    await expect(
      harness.callRpc("taskThreadsDetach", {
        taskId: task.id,
        threadId: "thr_dispatch1",
      }),
    ).resolves.toEqual({ threadId: "thr_dispatch1", wasMain: true });

    expect(mainThreadIds()).toEqual([]);

    await harness.dispose();
  });
});

describe("delegation seed prompt", () => {
  it("captures task context and the complete report-back contract", () => {
    const project: Project = {
      id: "01J00000000000000000000001",
      name: "Tasks plugin",
      prefix: "TASK",
      nextTaskNumber: 4,
      color: "blue",
      folderId: null,
      linkedBbProjectId: "proj_tasks",
      createdAt: "2026-07-15T17:00:00.000Z",
    };
    const task: Task = {
      id: "01J00000000000000000000002",
      projectId: project.id,
      number: 1,
      key: "TASK-1",
      title: "Delegate work",
      description:
        "Implement **preset-driven** delegation.\n\nKeep the prompt useful.",
      status: "todo",
      priority: "high",
      dueDate: null,
      parentTaskId: null,
      position: 1_024,
      createdAt: "2026-07-15T17:01:00.000Z",
      updatedAt: "2026-07-15T17:01:00.000Z",
    };
    const subtask: Task = {
      ...task,
      id: "01J00000000000000000000003",
      number: 2,
      key: "TASK-2",
      title: "Add focused tests",
      status: "in_progress",
      parentTaskId: task.id,
    };
    const comments: Comment[] = [
      {
        id: "01J00000000000000000000004",
        taskId: task.id,
        kind: "user",
        authorName: "Sawyer",
        presetName: null,
        threadId: null,
        body: "Preserve the existing domain path.",
        notifiedCount: 0,
        createdAt: "2026-07-15T17:02:00.000Z",
      },
      {
        id: "01J00000000000000000000005",
        taskId: task.id,
        kind: "agent",
        authorName: "Worker",
        presetName: "Sonnet · high",
        threadId: "thr_prior",
        body: "The schema study is complete.",
        notifiedCount: 0,
        createdAt: "2026-07-15T17:03:00.000Z",
      },
    ];

    expect(
      buildSeedPrompt({
        task,
        project,
        subtasks: [subtask],
        attachments: [
          {
            id: "01J00000000000000000000006",
            fileName: "delegation-notes.md",
          },
        ],
        recentComments: comments,
        presetInstructions: "Prefer focused changes.",
        extraInstructions: "Run the backend gates.",
      }),
    ).toMatchInlineSnapshot(`
      "# TASK-1 · Delegate work

      ## Description

      Implement **preset-driven** delegation.

      Keep the prompt useful.

      ## Project context

      - Name: Tasks plugin
      - Linked bb project: proj_tasks

      ## Sub-tasks

      - TASK-2 · Add focused tests (in_progress)

      ## Attachments

      - delegation-notes.md · 01J00000000000000000000006
        Fetch with: bb tasks attachment get 01J00000000000000000000006 --out <path>

      ## Recent comments

      ### Sawyer · user · 2026-07-15T17:02:00.000Z

      Preserve the existing domain path.

      ### Worker · agent · 2026-07-15T17:03:00.000Z

      The schema study is complete.

      ## Report-back contract

      You are working on task TASK-1. Use the bb tasks CLI: comment substantive updates (bb tasks comment TASK-1 --body ...), attach result artifacts, set status when done (bb tasks update TASK-1 --status in_review) or explain blockage in a comment. Your thread is already attached to the task.

      ## Preset instructions

      Prefer focused changes.

      ## Additional instructions

      Run the backend gates.
      "
    `);
  });
});
