import type { ComponentType } from "react";
import { fakeService, type makeThreadResponse } from "@get-bb/plugin/testing";
import {
  loadPluginApp,
  renderSlot,
  type RenderSlotOptions,
} from "@get-bb/plugin/testing/app";
import { TasksUi } from "./shared/contract.js";

type GetThread = (
  threadId: string,
) => Promise<ReturnType<typeof makeThreadResponse>>;

export class ThreadNotFound extends Error {}

function readMainThread(
  listTaskThreads: ((input: unknown) => unknown) | undefined,
  getThread: GetThread,
) {
  return async (input: unknown) => {
    const { taskThreads } = TasksUi.members.listTaskThreads.output.parse(
      await listTaskThreads?.(input),
    );
    const threadId = taskThreads.find(({ isMain }) => isMain)?.threadId;
    if (threadId === undefined) return { main: null };
    try {
      const thread = await getThread(threadId);
      return {
        main: {
          threadId,
          thread: {
            title: thread.title ?? thread.titleFallback,
            isArchived: thread.archivedAt !== null,
            isHidden: thread.visibility === "hidden",
          },
        },
      };
    } catch (error) {
      if (error instanceof ThreadNotFound)
        return { main: { threadId, thread: null } };
      throw error;
    }
  };
}

const missingThread: GetThread = async (threadId) => {
  throw new ThreadNotFound(threadId);
};

export const app = await loadPluginApp(() => import("./app.js"), {
  pluginId: "tasks",
});

const PREFIX = "svc.tasks.ui.";

export function renderTasks<Props extends object>(
  registration: { component: ComponentType<Props> },
  props: NoInfer<Props>,
  {
    rpc = {},
    getThread = missingThread,
    ...options
  }: RenderSlotOptions & { getThread?: GetThread } = {},
) {
  const tasks = fakeService(TasksUi, {
    mainThread: readMainThread(rpc.listTaskThreads, getThread),
    ...rpc,
  });
  const slot = renderSlot(registration, props, {
    pluginId: "tasks",
    appContext: app,
    ...options,
    services: [tasks],
  });
  return {
    ...slot,
    get rpcCalls() {
      return slot.rpcCalls.map(({ method, input }) => ({
        method: method.slice(PREFIX.length),
        input,
      }));
    },
    refreshMainThread(taskId: string) {
      tasks.refresh("mainThread", { taskId });
      return slot.settled();
    },
    refreshTags(tags: readonly string[]) {
      tasks.refreshTags(tags);
      return slot.settled();
    },
  };
}
