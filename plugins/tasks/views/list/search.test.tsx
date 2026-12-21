// @vitest-environment jsdom
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { Task } from "../../shared/contract.js";
import { LIST_PREFERENCE_STORAGE_KEY } from "./list-preference.js";
import {
  labelsByProject,
  makeTask,
  matchingTasks,
  rpcInput,
} from "../../test-fixtures.js";

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView ??= () => {};

const app = await loadPluginApp(() => import("../../app"));

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterEach(cleanup);

const PROJECT_ID = "01HZZZZZZZZZZZZZZZZZZZZZP1";

const project = {
  id: PROJECT_ID,
  name: "Synthetic",
  prefix: "SYN",
  nextTaskNumber: 8,
  color: "blue",
  folderId: null,
  linkedBbProjectId: null,
  createdAt: "2026-07-15T00:00:00.000Z",
};

function task(
  number: number,
  title: string,
  overrides: Partial<Task> = {},
): Task {
  return makeTask({
    id: `01HZZZZZZZZZZZZZZZZZZZZZT${number}`,
    projectId: PROJECT_ID,
    number,
    key: `SYN-${number}`,
    title,
    position: number,
    ...overrides,
  });
}

const runbook = task(1, "Deploy runbook");
const rotate = task(2, "Rotate keys");
const checklist = task(3, "Deploy checklist", { status: "done" });
const notes = task(4, "Release notes", {
  description: "Agree the deploy window",
});
const everyTask = [runbook, rotate, checklist, notes];

function renderList(
  tasks: readonly Task[],
  calls: Record<string, unknown>[] = [],
  subPath = "all",
) {
  return renderSlot(
    app.navPanels[0]!,
    { subPath },
    {
      rpc: {
        listProjects: () => ({ projects: [project] }),
        listFolders: () => ({ folders: [] }),
        listPresets: () => ({ presets: [] }),
        sidebarSummary: () => ({ projects: [] }),
        labelsByProject: labelsByProject([]),
        listTaskCardMeta: () => ({ cards: [] }),
        listAllTasks: (raw: unknown) => {
          calls.push(rpcInput(raw));
          return { tasks: matchingTasks(tasks, raw) };
        },
      },
    },
  );
}

function searchBox(slot: ReturnType<typeof renderList>) {
  return slot.getByRole("searchbox", { name: "Search tasks" });
}

function row(slot: ReturnType<typeof renderList>, key: string) {
  return slot.container.querySelector<HTMLElement>(`[data-task-key="${key}"]`);
}

describe("Tasks list search", () => {
  it("should match every term across key, title and description within the filters, without a server search", async () => {
    window.localStorage.setItem(
      LIST_PREFERENCE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        scopes: { all: { filters: { statuses: ["todo"] }, sort: "manual" } },
      }),
    );
    const calls: Record<string, unknown>[] = [];
    const slot = renderList(everyTask, calls);
    await slot.findByText("Rotate keys");

    fireEvent.change(searchBox(slot), { target: { value: "  deploy " } });

    await waitFor(() => expect(slot.queryByText("Rotate keys")).toBeNull());
    expect(slot.getByText("Deploy runbook")).toBeTruthy();
    expect(slot.getByText("Release notes")).toBeTruthy();
    expect(slot.queryByText("Deploy checklist")).toBeNull();

    fireEvent.change(searchBox(slot), { target: { value: "deploy WINDOW" } });

    await waitFor(() => expect(slot.queryByText("Deploy runbook")).toBeNull());
    expect(slot.getByText("Release notes")).toBeTruthy();
    expect(calls.some((input) => "search" in input)).toBe(false);

    fireEvent.keyDown(searchBox(slot), { key: "Escape" });

    expect(searchBox(slot)).toHaveProperty("value", "");
    expect(await slot.findByText("Rotate keys")).toBeTruthy();
  });

  it("should show a matching sub-task under its muted parent and count only the match", async () => {
    const parent = task(5, "Quarterly plan");
    const child = task(6, "Budget review", {
      parentTaskId: parent.id,
      description: "Finance sign-off",
    });
    const sibling = task(7, "Hiring", { parentTaskId: parent.id });
    const slot = renderList([...everyTask, parent, child, sibling]);
    await slot.findByText("Quarterly plan");
    expect(row(slot, child.key)).toBeNull();

    fireEvent.change(searchBox(slot), { target: { value: "finance" } });

    await waitFor(() => expect(row(slot, child.key)).not.toBeNull());
    expect(row(slot, parent.key)?.className).toContain("opacity-50");
    expect(row(slot, sibling.key)).toBeNull();
    expect(row(slot, runbook.key)).toBeNull();
    expect(slot.getByText("1 task")).toBeTruthy();

    fireEvent.change(searchBox(slot), { target: { value: "quarterly" } });

    await waitFor(() => expect(row(slot, child.key)).toBeNull());
    expect(row(slot, parent.key)?.className).not.toContain("opacity-50");
  });

  it("should match non-ASCII letters as typed", async () => {
    const greek = task(5, "ΟΣ");
    const slot = renderList([...everyTask, greek]);
    await slot.findByText("Rotate keys");

    fireEvent.change(searchBox(slot), { target: { value: "Σ" } });

    expect(await slot.findByText("ΟΣ")).toBeTruthy();
    await waitFor(() => expect(slot.queryByText("Rotate keys")).toBeNull());
  });

  it("should explain an empty result and clear the search from it", async () => {
    const slot = renderList(everyTask);
    await slot.findByText("Rotate keys");

    fireEvent.change(searchBox(slot), { target: { value: "nothing" } });
    expect(await slot.findByText("No tasks match “nothing”")).toBeTruthy();
    fireEvent.click(slot.getByText("Clear search"));

    expect(searchBox(slot)).toHaveProperty("value", "");
    expect(await slot.findByText("Rotate keys")).toBeTruthy();
  });

  it("should keep each list's search when the list is opened again", async () => {
    const first = renderList(everyTask);
    await first.findByText("Rotate keys");
    fireEvent.change(searchBox(first), { target: { value: "rotate" } });
    first.lifecycle.unmount();

    const reopened = renderList(everyTask);
    expect(searchBox(reopened)).toHaveProperty("value", "rotate");
    expect(await reopened.findByText("Rotate keys")).toBeTruthy();
    expect(reopened.queryByText("Deploy runbook")).toBeNull();
    reopened.lifecycle.unmount();

    const projectList = renderList(everyTask, [], PROJECT_ID);
    expect(searchBox(projectList)).toHaveProperty("value", "");
    expect(await projectList.findByText("Deploy runbook")).toBeTruthy();
  });
});
