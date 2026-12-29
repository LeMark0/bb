import { useMemo } from "react";
import { useSidebarThreads } from "@get-bb/plugin/experimental-ui";
import type { SidebarThread } from "@get-bb/plugin/ui";

export interface LiveThreads {
  ready: boolean;
  byId: ReadonlyMap<string, SidebarThread>;
}

export function useLiveThreads(): LiveThreads {
  const { status, threads } = useSidebarThreads();
  const byId = useMemo(
    () => new Map(threads.map((thread) => [thread.id, thread])),
    [threads],
  );
  return { ready: status !== "loading", byId };
}
