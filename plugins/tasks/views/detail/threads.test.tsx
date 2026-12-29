// @vitest-environment jsdom
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { SidebarThread } from "@get-bb/plugin/ui";
import { makeThreadResponse } from "@get-bb/plugin/testing";
import { app, renderTasks, ThreadNotFound } from "../../test-app.js";
import { makeTask, rpcInput } from "../../test-fixtures.js";
import { threadsChangedTags } from "../../shared/tags";

if (!window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

afterEach(cleanup);

const PROJECT_ID = "01HZZZZZZZZZZZZZZZZZZZZZP1";
const TASK_ID = "01HZZZZZZZZZZZZZZZZZZZZZT5";
const NEXT_TASK_ID = "01HZZZZZZZZZZZZZZZZZZZZZT6";
const THREAD_ROW_ID = "01HZZZZZZZZZZZZZZZZZZZZZR1";
const OFFLINE_ROW_ID = "01HZZZZZZZZZZZZZZZZZZZZZR2";

const task = makeTask({
  id: TASK_ID,
  projectId: PROJECT_ID,
  number: 5,
  key: "TSK-5",
  title: "Ship the PR pill",
  position: 1,
});

function taskThreadRow(id: string, threadId: string, title: string) {
  return {
    id,
    taskId: TASK_ID,
    threadId,
    presetName: "Attached",
    title,
    liveStatus: "working",
    isMain: false,
    attachedAt: "2026-07-15T00:00:00.000Z",
    updatedAt: "2026-07-15T00:00:00.000Z",
  };
}

function detailRpc(overrides: Record<string, unknown> = {}) {
  return {
    listProjects: () => ({
      projects: [
        {
          id: PROJECT_ID,
          name: "Tasks Plugin",
          prefix: "TSK",
          nextTaskNumber: 6,
          color: "blue",
          folderId: null,
          linkedBbProjectId: null,
          createdAt: "2026-07-15T00:00:00.000Z",
        },
      ],
    }),
    listFolders: () => ({ folders: [] }),
    listPresets: () => ({ presets: [] }),
    sidebarSummary: () => ({ projects: [] }),
    getTaskByKey: () => ({ task }),
    listTasks: (input: unknown) =>
      input !== null && rpcInput(input).parentTaskId
        ? { tasks: [] }
        : { tasks: [task] },
    listLabels: () => ({ labels: [] }),
    listAttachments: () => ({ attachments: [] }),
    listTaskThreads: () => ({
      taskThreads: [taskThreadRow(THREAD_ROW_ID, "thr_worker000", "Worker")],
    }),
    listTaskPullRequests: () => ({
      pullRequests: [],
      unavailableThreadIds: [],
    }),
    listComments: () => ({ comments: [] }),
    listBbProjects: () => ({ bbProjects: [] }),
    ...overrides,
  };
}

describe("task detail pull request pills", () => {
  it("detaches a thread from its card after confirmation and refreshes when the server invalidates", async () => {
    let detached = false;
    const slot = renderTasks(
      app.navPanels[0]!,
      { subPath: "task/TSK-5" },
      {
        rpc: detailRpc({
          listTaskThreads: () => ({
            taskThreads: detached
              ? []
              : [taskThreadRow(THREAD_ROW_ID, "thr_worker000", "Worker")],
          }),
          taskThreadsDetach: (input: unknown) => {
            detached = true;
            return { threadId: rpcInput(input).threadId, wasMain: false };
          },
        }),
      },
    );

    fireEvent.click(await slot.findByRole("button", { name: "Detach Worker" }));
    fireEvent.click(await slot.findByRole("button", { name: "Detach" }));

    await waitFor(() => {
      expect(slot.rpcCalls).toContainEqual({
        method: "taskThreadsDetach",
        input: { taskId: TASK_ID, threadId: "thr_worker000" },
      });
    });
    await slot.refreshTags(threadsChangedTags(TASK_ID));
    await waitFor(() => expect(slot.queryByText("Worker")).toBeNull());
  });

  it("revalidates PR state on window focus without a task-thread mutation", async () => {
    const basePullRequest = {
      url: "https://github.com/acme/bb/pull/12",
      number: 12,
      title: "Ship the PR pill",
      updatedAt: "2026-07-16T10:00:00.000Z",
      threadIds: ["thr_worker000"],
    };
    let lookupCount = 0;
    const slot = renderTasks(
      app.navPanels[0]!,
      { subPath: "task/TSK-5" },
      {
        rpc: detailRpc({
          listTaskPullRequests: () => {
            lookupCount += 1;
            return {
              pullRequests: [
                {
                  ...basePullRequest,
                  state: lookupCount === 1 ? "open" : "merged",
                },
              ],
              unavailableThreadIds: [],
            };
          },
        }),
      },
    );

    await slot.findByRole("link", {
      name: "Pull request #12: Ship the PR pill (Open)",
    });

    window.dispatchEvent(new Event("focus"));

    await waitFor(() => {
      expect(
        slot.getByRole("link", {
          name: "Pull request #12: Ship the PR pill (Merged)",
        }),
      ).toBeTruthy();
    });
  });
});

function sidebarThread(
  overrides: Pick<SidebarThread, "id" | "displayTitle" | "href"> &
    Partial<SidebarThread>,
): SidebarThread {
  return {
    projectId: "proj_bb0000000000000000000001",
    title: overrides.displayTitle,
    titleFallback: null,
    parentThreadId: null,
    parentNotifications: "auto",
    lifecycleOwnerThreadId: null,
    sourceThreadId: null,
    sectionId: null,
    originKind: null,
    originPluginId: null,
    providerId: "codex",
    status: "active",
    runtimeStatus: "active",
    queuedWork: "none",
    hasPendingInteraction: false,
    activity: {
      workflows: 0,
      backgroundAgents: 0,
      backgroundCommands: 0,
      planMode: 0,
    },
    indicator: "none",
    indicatorLabel: null,
    isUnread: false,
    isPinned: false,
    pinnedAt: null,
    pinSortKey: null,
    isArchived: false,
    archivedAt: null,
    isHidden: false,
    environment: null,
    host: null,
    createdAt: 0,
    updatedAt: 0,
    lastReadAt: null,
    latestAttentionAt: 0,
    experimental_statusChangedAt: 0,
    experimental_workEnvironmentIds: [],
    ...overrides,
  };
}

describe("task detail thread cards", () => {
  it("links Open thread to the live thread and shows its current title", async () => {
    const slot = renderTasks(
      app.navPanels[0]!,
      { subPath: "task/TSK-5" },
      {
        rpc: detailRpc(),
        sidebarThreads: {
          threads: [
            sidebarThread({
              id: "thr_worker000",
              displayTitle: "Cr-5 · Renamed worker",
              href: "/projects/proj_bb0000000000000000000001/threads/thr_worker000",
            }),
          ],
        },
      },
    );

    const link = await slot.findByRole("link", {
      name: "Open thread: Cr-5 · Renamed worker",
    });
    expect(link.getAttribute("href")).toBe(
      "/projects/proj_bb0000000000000000000001/threads/thr_worker000",
    );
    expect(slot.queryByText("Worker")).toBeNull();
    expect(
      slot.getByRole("button", { name: "Detach Cr-5 · Renamed worker" }),
    ).toBeTruthy();
  });

  it("opens threads missing from the live list by id and keeps their stored title", async () => {
    const slot = renderTasks(
      app.navPanels[0]!,
      { subPath: "task/TSK-5" },
      { rpc: detailRpc() },
    );

    fireEvent.click(
      await slot.findByRole("button", { name: "Open thread: Worker" }),
    );
    expect(slot.navigateCalls).toEqual([
      { method: "toThread", threadId: "thr_worker000" },
    ]);
  });

  it("names manual attachments once and keeps the preset for dispatched threads", async () => {
    const attachedAt = new Date(Date.now() - 6 * 60_000).toISOString();
    const slot = renderTasks(
      app.navPanels[0]!,
      { subPath: "task/TSK-5" },
      {
        rpc: detailRpc({
          listTaskThreads: () => ({
            taskThreads: [
              {
                ...taskThreadRow(THREAD_ROW_ID, "thr_worker000", "Worker"),
                attachedAt,
              },
              {
                ...taskThreadRow(OFFLINE_ROW_ID, "thr_manager0", "Manager"),
                presetName: "Akakiy Kurolesov · Chief Coordinator",
                attachedAt,
              },
            ],
          }),
        }),
      },
    );

    expect(await slot.findByText("Attached 6m ago")).toBeTruthy();
    expect(
      slot.getByText("Akakiy Kurolesov · Chief Coordinator · attached 6m ago"),
    ).toBeTruthy();
  });
});

const MANAGER_HREF =
  "/projects/proj_bb0000000000000000000001/threads/thr_manager0";
const WORKER_HREF =
  "/projects/proj_bb0000000000000000000001/threads/thr_worker000";

function managerRow(isMain: boolean) {
  return {
    ...taskThreadRow(OFFLINE_ROW_ID, "thr_manager0", "Manager (stored)"),
    isMain,
  };
}

function workerRow() {
  return taskThreadRow(THREAD_ROW_ID, "thr_worker000", "Worker");
}

function renderDetail(
  taskThreads: () => unknown[],
  options: Omit<NonNullable<Parameters<typeof renderTasks>[2]>, "rpc"> & {
    rpc?: Record<string, unknown>;
  } = {},
) {
  const { rpc, ...rest } = options;
  return renderTasks(
    app.navPanels[0]!,
    { subPath: "task/TSK-5" },
    {
      ...rest,
      rpc: detailRpc({
        listTaskThreads: () => ({ taskThreads: taskThreads() }),
        ...rpc,
      }),
    },
  );
}

function managerInBb(title: string) {
  const initial = makeThreadResponse({ id: "thr_manager0", title });
  let thread: typeof initial | null = initial;
  return {
    read: async () => {
      if (thread === null) throw new ThreadNotFound();
      return thread;
    },
    edit(
      change: Partial<
        Pick<typeof initial, "title" | "archivedAt" | "visibility">
      >,
    ) {
      if (thread === null) throw new ThreadNotFound();
      thread = { ...thread, ...change };
    },
    delete() {
      thread = null;
    },
  };
}

describe("task thread shortcut row", () => {
  it("offers no shortcut when no thread is attached", async () => {
    const slot = renderDetail(() => []);

    await slot.findByRole("textbox", { name: "Task title" });
    expect(slot.queryByText("Main thread")).toBeNull();
    expect(slot.queryByText("Thread")).toBeNull();
    expect(slot.queryByRole("button", { name: /^Threads/ })).toBeNull();
  });

  it("links a single unmarked thread without calling it main", async () => {
    const slot = renderDetail(() => [workerRow()], {
      sidebarThreads: {
        threads: [
          sidebarThread({
            id: "thr_worker000",
            displayTitle: "Live worker",
            href: WORKER_HREF,
          }),
        ],
      },
    });

    const link = await slot.findByRole("link", {
      name: "Open thread: Live worker, working",
    });
    expect(link.getAttribute("href")).toBe(WORKER_HREF);
    expect(slot.queryByText("Main thread")).toBeNull();
  });

  it("lists several unmarked threads in a neutral chooser whose items open by id", async () => {
    const slot = renderDetail(() => [managerRow(false), workerRow()], {
      sidebarThreads: {
        threads: [
          sidebarThread({
            id: "thr_worker000",
            displayTitle: "Worker",
            href: WORKER_HREF,
          }),
        ],
      },
    });

    const trigger = await slot.findByRole("button", { name: "Threads (2)" });
    fireEvent.keyDown(trigger, { key: "Enter" });

    const items = await slot.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Manager (stored)",
      "Worker",
    ]);
    expect(
      items.filter(
        (item) => item.tagName === "A" || item.querySelector("a, button"),
      ),
    ).toEqual([]);
    expect(slot.queryByText("Main thread")).toBeNull();
    fireEvent.click(items[1]!);
    expect(slot.navigateCalls).toContainEqual({
      method: "toThread",
      threadId: "thr_worker000",
    });
  });

  it("links the stored main thread by its live title and jumps to the other threads", async () => {
    const slot = renderDetail(() => [managerRow(true), workerRow()], {
      sidebarThreads: {
        threads: [
          sidebarThread({
            id: "thr_manager0",
            displayTitle: "Cr-10 · Live manager",
            href: MANAGER_HREF,
          }),
        ],
      },
    });

    const link = await slot.findByRole("link", {
      name: "Open main thread: Cr-10 · Live manager, working",
    });
    expect(link.getAttribute("href")).toBe(MANAGER_HREF);

    fireEvent.click(slot.getByRole("button", { name: "+1 thread" }));
    expect(document.activeElement).toBe(
      slot.getByRole("region", { name: "Agent threads" }),
    );
    expect(
      slot.getByRole("button", { name: "Make Worker the main thread" }),
    ).toBeTruthy();
    expect(
      slot.queryByRole("button", {
        name: "Make Cr-10 · Live manager the main thread",
      }),
    ).toBeNull();
  });

  it("keeps an archived main thread labelled and never promotes its released child", async () => {
    const slot = renderDetail(() => [managerRow(true), workerRow()], {
      sidebarThreads: {
        threads: [
          sidebarThread({
            id: "thr_worker000",
            displayTitle: "Released worker",
            href: WORKER_HREF,
            parentThreadId: null,
          }),
        ],
      },
      getThread: async () =>
        makeThreadResponse({
          id: "thr_manager0",
          title: "Archived manager",
          archivedAt: Date.now(),
        }),
    });

    const opener = await slot.findByRole("button", {
      name: "Open main thread: Archived manager, working, archived",
    });
    fireEvent.click(opener);
    expect(slot.navigateCalls).toContainEqual({
      method: "toThread",
      threadId: "thr_manager0",
    });
    expect(
      slot.getByRole("button", {
        name: "Make Released worker the main thread",
      }),
    ).toBeTruthy();
    expect(
      slot.getByRole("button", { name: "Detach Archived manager" }),
    ).toBeTruthy();
    expect(slot.queryByText("Manager (stored)")).toBeNull();
  });

  it("re-resolves a completed archived main when Refresh follows its deletion", async () => {
    let deleted = false;
    const rows = () => [{ ...managerRow(true), liveStatus: "completed" }];
    const slot = renderDetail(rows, {
      getThread: async () => {
        if (deleted) throw new ThreadNotFound();
        return makeThreadResponse({
          id: "thr_manager0",
          title: "Archived manager",
          archivedAt: Date.now(),
        });
      },
    });
    await slot.findByRole("button", {
      name: /^Open main thread: Archived manager/,
    });

    deleted = true;
    fireEvent.click(slot.getByRole("button", { name: "Refresh tasks" }));

    expect(await slot.findByText("Main thread unavailable")).toBeTruthy();
    expect(
      slot.queryByRole("button", { name: /^Open main thread/ }),
    ).toBeNull();
  });

  it("recovers a main whose lookup failed once a threads signal arrives", async () => {
    let failing = true;
    const rows = () => [managerRow(true)];
    const slot = renderDetail(rows, {
      getThread: async () => {
        if (failing) throw new Error("network down");
        return makeThreadResponse({
          id: "thr_manager0",
          title: "Archived manager",
          archivedAt: Date.now(),
        });
      },
    });
    expect(await slot.findByText("Main thread unavailable")).toBeTruthy();

    failing = false;
    await slot.refreshTags(threadsChangedTags(TASK_ID));

    expect(
      await slot.findByRole("button", {
        name: "Open main thread: Archived manager, working, archived",
      }),
    ).toBeTruthy();
    expect(slot.queryByText("Main thread unavailable")).toBeNull();
  });

  it("should follow each change of the main thread when bb has it read again, without a list read", async () => {
    const manager = managerInBb("Manager");
    const slot = renderDetail(() => [managerRow(true)], {
      getThread: manager.read,
    });
    await slot.findByRole("button", {
      name: "Open main thread: Manager, working",
    });
    const readAgain = () => slot.refreshMainThread(TASK_ID);
    const listReads = () =>
      slot.rpcCalls.filter((call) => call.method === "listTaskThreads").length;
    const before = listReads();

    manager.edit({ title: "Renamed manager" });
    await readAgain();
    await slot.findByRole("button", {
      name: "Open main thread: Renamed manager, working",
    });

    manager.edit({ archivedAt: Date.now() });
    await readAgain();
    await slot.findByRole("button", {
      name: "Open main thread: Renamed manager, working, archived",
    });

    manager.edit({ archivedAt: null, visibility: "hidden" });
    await readAgain();
    await slot.findByRole("button", {
      name: "Open main thread: Renamed manager, working, hidden",
    });

    manager.delete();
    await readAgain();
    expect(await slot.findByText("Main thread unavailable")).toBeTruthy();
    expect(listReads()).toBe(before);
  });

  const openMain = (title: string) => ({
    name: `Open main thread: ${title}, working`,
  });

  function heldReads() {
    const reads: {
      answer: (title: string) => Promise<void>;
      fail: () => Promise<void>;
    }[] = [];
    const settle = (run: () => void) =>
      act(async () => {
        run();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    const threadId = "thr_manager0";
    const mainThread = () =>
      new Promise((resolve, reject) => {
        reads.push({
          answer: (title) =>
            settle(() =>
              resolve({
                main: {
                  threadId,
                  thread: {
                    title,
                    isArchived: false,
                    isHidden: false,
                  },
                },
              }),
            ),
          fail: () => settle(() => reject(new Error("offline"))),
        });
      });
    return { reads, mainThread };
  }

  async function renderHeldManager() {
    const { reads, mainThread } = heldReads();
    const slot = renderDetail(() => [managerRow(true)], {
      rpc: { mainThread },
    });
    await slot.findAllByText("Main thread");
    await waitFor(() => expect(reads).toHaveLength(1));
    const readAgain = async () => {
      const started = reads.length;
      fireEvent.click(slot.getByRole("button", { name: "Refresh tasks" }));
      await waitFor(() => expect(reads).toHaveLength(started + 1));
      return reads[started]!;
    };
    return { slot, firstRead: reads[0]!, readAgain };
  }

  it("should show the title bb has now after every Refresh, though the list is the same", async () => {
    const manager = managerInBb("Before");
    const slot = renderDetail(() => [managerRow(true)], {
      getThread: manager.read,
    });
    await slot.findByRole("button", openMain("Before"));

    for (const title of ["First", "Second", "Third"]) {
      manager.edit({ title });
      fireEvent.click(slot.getByRole("button", { name: "Refresh tasks" }));
      expect(await slot.findByRole("button", openMain(title))).toBeTruthy();
    }
  });

  it("should keep the last title while a read is loading and after it fails", async () => {
    const { slot, firstRead, readAgain } = await renderHeldManager();
    await firstRead.answer("Known");

    const next = await readAgain();
    expect(slot.getByRole("button", openMain("Known"))).toBeTruthy();

    await next.fail();
    expect(slot.getByRole("button", openMain("Known"))).toBeTruthy();
    expect(slot.queryByText("Main thread unavailable")).toBeNull();
  });

  it("should show the thread as unavailable when the read fails and nothing else is known", async () => {
    const { slot, firstRead } = await renderHeldManager();
    expect(slot.queryByText("Main thread unavailable")).toBeNull();

    await firstRead.fail();

    expect(slot.getByText("Main thread unavailable")).toBeTruthy();
  });

  it("should not show what was read for the previous main thread on the new one", async () => {
    let rows = [managerRow(true), workerRow()];
    const slot = renderDetail(() => rows, {
      rpc: {
        mainThread: () => ({
          main: {
            threadId: "thr_manager0",
            thread: {
              title: "Found manager",
              isArchived: false,
              isHidden: false,
            },
          },
        }),
      },
    });
    await slot.findByRole("button", openMain("Found manager"));

    rows = [managerRow(false), { ...workerRow(), isMain: true }];
    await slot.refreshTags(threadsChangedTags(TASK_ID));

    await slot.findByRole("button", {
      name: "Make Manager (stored) the main thread",
    });
    expect(slot.queryByText("Found manager")).toBeNull();
    expect(
      slot.queryByRole("button", { name: /^Open main thread/ }),
    ).toBeNull();
    expect(slot.queryByText("Main thread unavailable")).toBeNull();
  });

  it("should keep late reads for the previous task out of the current one", async () => {
    const nextTask = makeTask({
      id: NEXT_TASK_ID,
      projectId: PROJECT_ID,
      number: 6,
      key: "TSK-6",
      title: "Next task",
      position: 2,
    });
    let answerPrevious = () => {};
    const previousHeld = new Promise<void>((resolve) => {
      answerPrevious = resolve;
    });
    let isListHeld = false;
    const slot = renderDetail(() => [], {
      rpc: {
        getTaskByKey: (input: unknown) => ({
          task: rpcInput(input).taskKey === "TSK-6" ? nextTask : task,
        }),
        listTaskThreads: async (input: unknown) => {
          if (rpcInput(input).taskId === NEXT_TASK_ID)
            return {
              taskThreads: [
                { ...workerRow(), taskId: NEXT_TASK_ID, isMain: true },
              ],
            };
          if (isListHeld) await previousHeld;
          return { taskThreads: [managerRow(true)] };
        },
      },
      getThread: async (threadId) => {
        if (threadId === "thr_worker000")
          return makeThreadResponse({ id: threadId, title: "Next worker" });
        await previousHeld;
        return makeThreadResponse({ id: threadId, title: "Late manager" });
      },
    });
    await slot.findAllByText("Main thread");
    isListHeld = true;
    fireEvent.click(slot.getByRole("button", { name: "Refresh tasks" }));

    const Panel = app.navPanels[0]!.component;
    slot.lifecycle.rerender(<Panel subPath="task/TSK-6" />);
    await slot.findByRole("button", openMain("Next worker"));
    await act(async () => {
      answerPrevious();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(slot.getByRole("button", openMain("Next worker"))).toBeTruthy();
    expect(slot.queryByText(/Late manager|Manager \(stored\)/)).toBeNull();
  });

  it("should leave the task without a main thread after detaching it or clearing the choice", async () => {
    let rows = [managerRow(true), workerRow()];
    const slot = renderDetail(() => rows, {
      rpc: {
        taskThreadsDetach: (input: unknown) => {
          rows = [workerRow()];
          return { threadId: rpcInput(input).threadId, wasMain: true };
        },
      },
    });
    fireEvent.click(
      await slot.findByRole("button", { name: "Detach Manager (stored)" }),
    );
    fireEvent.click(await slot.findByRole("button", { name: "Detach" }));
    await waitFor(() =>
      expect(slot.rpcCalls).toContainEqual({
        method: "taskThreadsDetach",
        input: { taskId: TASK_ID, threadId: "thr_manager0" },
      }),
    );
    await slot.refreshTags(threadsChangedTags(TASK_ID));
    expect(
      await slot.findByRole("button", { name: "Open thread: Worker, working" }),
    ).toBeTruthy();

    rows = [managerRow(true), workerRow()];
    await slot.refreshTags(threadsChangedTags(TASK_ID));
    await slot.findByText("+1 thread");
    rows = [managerRow(false), workerRow()];
    await slot.refreshTags(threadsChangedTags(TASK_ID));
    expect(
      await slot.findByRole("button", { name: "Threads (2)" }),
    ).toBeTruthy();
    expect(slot.queryByText("Main thread")).toBeNull();
  });

  it("names the current thread when it is the only unmarked attachment", async () => {
    const slot = renderDetail(() => [workerRow()], {
      context: {
        projectId: "proj_bb0000000000000000000001",
        threadId: "thr_worker000",
      },
      sidebarThreads: {
        threads: [
          sidebarThread({
            id: "thr_worker000",
            displayTitle: "Live worker",
            href: WORKER_HREF,
          }),
        ],
      },
    });

    expect(await slot.findAllByText("This thread")).toHaveLength(2);
    expect(slot.queryByRole("link", { name: /^Open thread/ })).toBeNull();
  });

  it("shows an unavailable main thread with its last known title and no link", async () => {
    const slot = renderDetail(() => [managerRow(true)], {
      getThread: async () => {
        throw new ThreadNotFound();
      },
    });

    expect(await slot.findByText("Main thread unavailable")).toBeTruthy();
    expect(slot.getByText("last known: Manager (stored)")).toBeTruthy();
    expect(slot.queryByRole("link", { name: /^Open main thread/ })).toBeNull();
    expect(
      slot.queryByRole("button", { name: /^Open main thread/ }),
    ).toBeNull();
    expect(slot.getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(
      slot.queryByRole("button", { name: "Open thread: Manager (stored)" }),
    ).toBeNull();
    expect(
      slot.getByRole("button", { name: "Detach Manager (stored)" }),
    ).toBeTruthy();
  });

  it("keeps the main card's opener while the live thread list is still loading", async () => {
    const slot = renderDetail(() => [managerRow(true)], {
      sidebarThreads: { status: "loading" },
    });

    expect(
      await slot.findByRole("button", {
        name: "Open thread: Manager (stored)",
      }),
    ).toBeTruthy();
    expect(slot.queryByText("Main thread unavailable")).toBeNull();
    expect(slot.queryByText("Unavailable")).toBeNull();
  });

  it("marks a hidden main thread", async () => {
    const slot = renderDetail(() => [managerRow(true)], {
      sidebarThreads: {
        threads: [
          sidebarThread({
            id: "thr_manager0",
            displayTitle: "Hidden manager",
            href: MANAGER_HREF,
            isHidden: true,
          }),
        ],
      },
    });

    expect(
      await slot.findByRole("link", {
        name: "Open main thread: Hidden manager, working, hidden",
      }),
    ).toBeTruthy();
  });

  it("names the current thread instead of linking to itself", async () => {
    const slot = renderDetail(() => [managerRow(true)], {
      context: {
        projectId: "proj_bb0000000000000000000001",
        threadId: "thr_manager0",
      },
      sidebarThreads: {
        threads: [
          sidebarThread({
            id: "thr_manager0",
            displayTitle: "Cr-10 · Live manager",
            href: MANAGER_HREF,
          }),
        ],
      },
    });

    expect(await slot.findAllByText("This thread")).toHaveLength(2);
    expect(slot.queryByRole("link", { name: /^Open main thread/ })).toBeNull();
    expect(
      slot.queryByRole("link", { name: "Open thread: Cr-10 · Live manager" }),
    ).toBeNull();
  });

  it("ignores a late lookup for a thread that is no longer main", async () => {
    let mainIsManager = true;
    let resolveLookup: (
      value: ReturnType<typeof makeThreadResponse>,
    ) => void = () => {};
    const lookup = new Promise<ReturnType<typeof makeThreadResponse>>(
      (resolve) => {
        resolveLookup = resolve;
      },
    );
    const slot = renderDetail(
      () =>
        mainIsManager
          ? [managerRow(true), workerRow()]
          : [managerRow(false), { ...workerRow(), isMain: true }],
      {
        sidebarThreads: {
          threads: [
            sidebarThread({
              id: "thr_worker000",
              displayTitle: "Live worker",
              href: WORKER_HREF,
            }),
          ],
        },
        getThread: () => lookup,
      },
    );
    await slot.findByRole("link", { name: /^Open thread: Live worker/ });

    mainIsManager = false;
    fireEvent.click(slot.getByRole("button", { name: "Refresh tasks" }));
    await slot.findByRole("link", {
      name: "Open main thread: Live worker, working",
    });
    await act(async () =>
      resolveLookup(
        makeThreadResponse({
          id: "thr_manager0",
          title: "Stale manager",
          archivedAt: Date.now(),
        }),
      ),
    );

    await waitFor(() =>
      expect(
        slot.getByRole("link", {
          name: "Open main thread: Live worker, working",
        }),
      ).toBeTruthy(),
    );
    expect(slot.queryByText("Stale manager")).toBeNull();
    expect(slot.queryByText("Archived")).toBeNull();
  });

  const liveManagerAndWorker = {
    threads: [
      sidebarThread({
        id: "thr_manager0",
        displayTitle: "Manager",
        href: MANAGER_HREF,
      }),
      sidebarThread({
        id: "thr_worker000",
        displayTitle: "Worker",
        href: WORKER_HREF,
      }),
    ],
  };

  it("makes a thread main from its card and moves focus to the new main card", async () => {
    let mainIsWorker = false;
    const slot = renderDetail(
      () =>
        mainIsWorker
          ? [{ ...workerRow(), isMain: true }, managerRow(false)]
          : [managerRow(true), workerRow()],
      {
        sidebarThreads: liveManagerAndWorker,
        rpc: {
          taskThreadsSetMain: (input: unknown) => {
            mainIsWorker = true;
            return { mainThreadId: rpcInput(input).threadId };
          },
        },
      },
    );

    fireEvent.click(
      await slot.findByRole("button", { name: "Make Worker the main thread" }),
    );

    await waitFor(() =>
      expect(document.activeElement).toBe(
        slot.getByRole("link", { name: "Open thread: Worker" }),
      ),
    );
    expect(slot.rpcCalls).toContainEqual({
      method: "taskThreadsSetMain",
      input: { taskId: TASK_ID, threadId: "thr_worker000" },
    });
    expect(slot.getByText("Worker is now the main thread")).toBeTruthy();
    expect(
      slot.getByRole("button", { name: "Make Manager the main thread" }),
    ).toBeTruthy();
  });

  it("keeps the Make main focus request through a refresh that still shows the old main", async () => {
    let mainIsWorker = false;
    let acknowledge = () => {};
    const slot = renderDetail(
      () =>
        mainIsWorker
          ? [{ ...workerRow(), isMain: true }, managerRow(false)]
          : [managerRow(true), workerRow()],
      {
        sidebarThreads: liveManagerAndWorker,
        rpc: {
          taskThreadsSetMain: (input: unknown) =>
            new Promise((resolve) => {
              acknowledge = () => {
                mainIsWorker = true;
                resolve({ mainThreadId: rpcInput(input).threadId });
              };
            }),
        },
      },
    );
    const listCalls = () =>
      slot.rpcCalls.filter((call) => call.method === "listTaskThreads").length;

    fireEvent.click(
      await slot.findByRole("button", { name: "Make Worker the main thread" }),
    );
    await waitFor(() =>
      expect(slot.rpcCalls).toContainEqual({
        method: "taskThreadsSetMain",
        input: { taskId: TASK_ID, threadId: "thr_worker000" },
      }),
    );
    const before = listCalls();
    await slot.refreshTags(threadsChangedTags(TASK_ID));
    await waitFor(() => expect(listCalls()).toBeGreaterThan(before));
    await act(async () => acknowledge());

    await waitFor(() =>
      expect(document.activeElement).toBe(
        slot.getByRole("link", { name: "Open thread: Worker" }),
      ),
    );
  });

  it("leaves focus alone after a failed Make main or a background refresh", async () => {
    const slot = renderDetail(() => [managerRow(true), workerRow()], {
      sidebarThreads: liveManagerAndWorker,
      rpc: {
        taskThreadsSetMain: () => {
          throw new Error("set main failed");
        },
      },
    });
    const title = await slot.findByRole("textbox", { name: "Task title" });
    title.focus();

    fireEvent.click(
      await slot.findByRole("button", { name: "Make Worker the main thread" }),
    );
    await waitFor(() =>
      expect(slot.rpcCalls).toContainEqual({
        method: "taskThreadsSetMain",
        input: { taskId: TASK_ID, threadId: "thr_worker000" },
      }),
    );
    await slot.refreshTags(threadsChangedTags(TASK_ID));
    await waitFor(() =>
      expect(
        slot.rpcCalls.filter((call) => call.method === "listTaskThreads")
          .length,
      ).toBeGreaterThan(1),
    );

    expect(document.activeElement).toBe(title);
    expect(slot.queryByText("Worker is now the main thread")).toBeNull();
  });

  it("warns that detaching the main thread leaves the task without one", async () => {
    const slot = renderDetail(() => [managerRow(true), workerRow()]);

    fireEvent.click(
      await slot.findByRole("button", { name: "Detach Manager (stored)" }),
    );

    expect(
      await slot.findByText(
        /This is the task's main thread\. After you detach it, the task has no main thread until you choose one\./,
      ),
    ).toBeTruthy();
  });
});
