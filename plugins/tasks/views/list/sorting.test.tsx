// @vitest-environment jsdom
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { COMPACT_VIEWPORT_QUERY } from "@/components/ui/hooks/use-compact-viewport";
import type { Task } from "../../shared/contract.js";
import {
  makeTask,
  labelsByProject,
  matchingTasks,
} from "../../test-fixtures.js";

window.matchMedia = (query: string) => ({
  matches: query === COMPACT_VIEWPORT_QUERY,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
});
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView ??= () => {};

const app = await loadPluginApp(() => import("../../app"));

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(cleanup);

const PROJECT_ID = "01HZZZZZZZZZZZZZZZZZZZZZP1";

const project = {
  id: PROJECT_ID,
  name: "Tasks Plugin",
  prefix: "TSK",
  nextTaskNumber: 5,
  color: "blue",
  folderId: null,
  linkedBbProjectId: null,
  createdAt: "2026-07-15T00:00:00.000Z",
};

function task(
  number: number,
  status: Task["status"],
  priority: Task["priority"],
  dueDate: string | null,
  createdAt: string,
  updatedAt: string,
  parentTaskId: string | null = null,
): Task {
  return makeTask({
    id: `01HZZZZZZZZZZZZZZZZZZZZZT${number}`,
    projectId: PROJECT_ID,
    number,
    key: `TSK-${number}`,
    title: `Task ${number}`,
    status,
    priority,
    dueDate,
    position: number,
    createdAt: `${createdAt}T09:00:00.000Z`,
    updatedAt: `${updatedAt}T09:00:00.000Z`,
    parentTaskId,
  });
}

const tasks = [
  task(1, "todo", "none", "2026-07-20", "2026-07-10", "2026-07-14"),
  task(2, "todo", "urgent", null, "2026-07-12", "2026-07-17"),
  task(3, "done", "low", null, "2026-07-11", "2026-07-13"),
  task(4, "done", "high", "2026-07-18", "2026-07-09", "2026-07-16"),
  task(5, "todo", "low", "2026-07-25", "2026-07-13", "2026-07-13"),
];

function renderList(listed: readonly Task[] = tasks) {
  return renderSlot(
    app.navPanels[0]!,
    { subPath: PROJECT_ID },
    {
      rpc: {
        listProjects: () => ({ projects: [project] }),
        listFolders: () => ({ folders: [] }),
        listPresets: () => ({ presets: [] }),
        sidebarSummary: () => ({ projects: [] }),
        listLabels: () => ({ labels: [] }),
        labelsByProject: labelsByProject([]),
        listAllTasks: (raw: unknown) => ({ tasks: matchingTasks(listed, raw) }),
        listTaskCardMeta: () => ({ cards: [] }),
        listTaskThreads: () => ({ taskThreads: [] }),
        listComments: () => ({ comments: [] }),
        listAttachments: () => ({ attachments: [] }),
      },
    },
  );
}

async function rowOrder(slot: ReturnType<typeof renderList>) {
  await slot.findByText("TSK-1");
  const keys = Array.from(
    slot.container.querySelectorAll("[data-task-key]"),
  ).map((row) => row.getAttribute("data-task-key"));
  expect(keys).toHaveLength(tasks.length);
  return keys;
}

async function selectSort(slot: ReturnType<typeof renderList>, label: string) {
  fireEvent.click(slot.getByRole("button", { name: /Sort/ }));
  const drawer = await slot.findByRole("dialog", { name: "Sort tasks" });
  fireEvent.click(
    await within(drawer).findByRole("menuitemcheckbox", { name: label }),
  );
}

describe("list sorting (compact viewport)", () => {
  it("renders manual order, then reorders within status groups", async () => {
    const slot = renderList();
    expect(await rowOrder(slot)).toEqual([
      "TSK-1",
      "TSK-2",
      "TSK-5",
      "TSK-3",
      "TSK-4",
    ]);

    await selectSort(slot, "Priority");
    await waitFor(async () =>
      expect(await rowOrder(slot)).toEqual([
        "TSK-2",
        "TSK-5",
        "TSK-1",
        "TSK-4",
        "TSK-3",
      ]),
    );

    await selectSort(slot, "Due date");
    await waitFor(async () =>
      expect(await rowOrder(slot)).toEqual([
        "TSK-1",
        "TSK-5",
        "TSK-2",
        "TSK-4",
        "TSK-3",
      ]),
    );

    await selectSort(slot, "Created date");
    await waitFor(async () =>
      expect(await rowOrder(slot)).toEqual([
        "TSK-5",
        "TSK-2",
        "TSK-1",
        "TSK-3",
        "TSK-4",
      ]),
    );

    await selectSort(slot, "Last updated");
    await waitFor(async () =>
      expect(await rowOrder(slot)).toEqual([
        "TSK-2",
        "TSK-1",
        "TSK-5",
        "TSK-4",
        "TSK-3",
      ]),
    );
  });

  it("keeps the Last updated choice and order after the list remounts", async () => {
    const slot = renderList();
    await selectSort(slot, "Last updated");
    await waitFor(() =>
      expect(slot.getByRole("button", { name: /Sort/ }).textContent).toContain(
        "Last updated",
      ),
    );
    slot.lifecycle.unmount();

    const remounted = renderList();
    await waitFor(async () =>
      expect(await rowOrder(remounted)).toEqual([
        "TSK-2",
        "TSK-1",
        "TSK-5",
        "TSK-4",
        "TSK-3",
      ]),
    );
    expect(
      remounted.getByRole("button", { name: /Sort/ }).textContent,
    ).toContain("Last updated");
  });

  it("offers every sort mode in the compact drawer and marks the active one", async () => {
    const slot = renderList();
    await slot.findByText("TSK-1");

    fireEvent.click(slot.getByRole("button", { name: /Sort/ }));
    const drawer = await slot.findByRole("dialog", { name: "Sort tasks" });
    const options = await within(drawer).findAllByRole("menuitemcheckbox");
    expect(options.map((option) => option.textContent)).toEqual([
      "Manual",
      "Priority",
      "Due date",
      "Created date",
      "Last updated",
    ]);
    expect(
      options.map((option) => option.getAttribute("aria-checked")),
    ).toEqual(["true", "false", "false", "false", "false"]);

    fireEvent.click(
      await within(drawer).findByRole("menuitemcheckbox", {
        name: "Priority",
      }),
    );
    await waitFor(() =>
      expect(slot.getByRole("button", { name: /Sort/ }).textContent).toContain(
        "Priority",
      ),
    );
  });

  it("orders expanded sub-tasks by the chosen date sort under their parent", async () => {
    const parentId = tasks[0]!.id;
    const nested = [
      ...tasks,
      task(6, "todo", "none", null, "2026-07-14", "2026-07-15", parentId),
      task(7, "todo", "none", null, "2026-07-16", "2026-07-14", parentId),
      task(8, "done", "none", null, "2026-07-15", "2026-07-18", parentId),
    ];
    const slot = renderList(nested);
    fireEvent.click(
      await slot.findByRole("button", { name: "Expand sub-tasks of TSK-1" }),
    );
    const order = () =>
      Array.from(slot.container.querySelectorAll("[data-task-key]")).map(
        (row) => row.getAttribute("data-task-key"),
      );

    await selectSort(slot, "Created date");
    await waitFor(() =>
      expect(order()).toEqual([
        "TSK-5",
        "TSK-2",
        "TSK-1",
        "TSK-7",
        "TSK-8",
        "TSK-6",
        "TSK-3",
        "TSK-4",
      ]),
    );

    await selectSort(slot, "Last updated");
    await waitFor(() =>
      expect(order()).toEqual([
        "TSK-2",
        "TSK-1",
        "TSK-8",
        "TSK-6",
        "TSK-7",
        "TSK-5",
        "TSK-4",
        "TSK-3",
      ]),
    );
  });
});
