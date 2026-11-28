import { spawn } from "node:child_process";
import { once } from "node:events";
import { readProcessIdentity } from "@bb/process-utils";
import { hasExited, waitForExit } from "@bb/test-helpers";
import { expect, it, onTestFinished } from "vitest";
import { stopVerifiedProcess } from "../src/verified-process-stop.js";

it("verifies a real process's command and start time before stopping it", async () => {
  const token = `bb-process-identity-${crypto.randomUUID()}`;
  const startedAt = new Date().toISOString();
  const child = spawn(
    process.execPath,
    [
      "-e",
      'setInterval(() => {}, 1000); process.stdout.write("ready");',
      token,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  const closed = once(child, "close");
  onTestFinished(async () => {
    child.kill("SIGKILL");
    await closed;
  });
  await once(child.stdout, "data");
  if (child.pid === undefined) throw new Error("Child did not start");
  const readStartedAt = Date.now();
  const identity = await readProcessIdentity(child.pid);
  const readReport = `identity read for pid ${child.pid} returned ${JSON.stringify(identity)} after ${Date.now() - readStartedAt}ms`;
  expect(identity?.command ?? "", readReport).toContain(token);
  expect(identity?.startedAt ?? null, readReport).not.toBeNull();
  const args = {
    pid: child.pid,
    startedAt,
    signal: "SIGTERM" as const,
    timeoutMs: 2_000,
    killTimeoutMs: 2_000,
    verifyTokens: [token],
  };
  await Promise.all(
    [
      { overrides: { verifyTokens: ["wrong-token"] }, reason: "command" },
      {
        overrides: { startedAt: "2000-01-01T00:00:00Z" },
        reason: "start-time",
      },
    ].map(async ({ overrides, reason }) => {
      await expect(
        stopVerifiedProcess({ ...args, ...overrides }),
      ).resolves.toMatchObject({ kind: "unverified", reason });
      expect(hasExited(child)).toBe(false);
    }),
  );
  await expect(stopVerifiedProcess(args)).resolves.toEqual({
    kind: "stopped",
    usedKill: false,
  });
  await expect(waitForExit(child)).resolves.toBeUndefined();
}, 90_000);
