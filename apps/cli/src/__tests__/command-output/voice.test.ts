import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  runCommand,
  setupCommandOutputTestEnvironment,
  type CommandRegistrar,
} from "../helpers/command-output-harness.js";
import { registerVoiceCommands } from "../../commands/voice.js";

describe("bb voice transcribe", () => {
  setupCommandOutputTestEnvironment();

  const register: CommandRegistrar = (program) =>
    registerVoiceCommands(program, () => "http://server");
  const fetchMock = vi.fn<typeof fetch>();
  let dir = "";
  let clip = "";

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "bb-voice-"));
    clip = join(dir, "clip.webm");
    await writeFile(clip, "audio");
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => Response.json({ text: "Привет" }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true, force: true });
  });

  function sentLanguage(): FormDataEntryValue | null {
    const body = fetchMock.mock.calls.at(-1)?.[1]?.body;
    if (!(body instanceof FormData)) throw new Error("No form was sent");
    return body.get("language");
  }

  it("sends the chosen language and detects by default", async () => {
    await runCommand(
      ["voice", "transcribe", clip, "--language", "ru"],
      register,
    );
    expect(sentLanguage()).toBe("ru");

    await runCommand(["voice", "transcribe", clip], register);
    expect(sentLanguage()).toBe("auto");
  });

  it("refuses an unknown language without sending the recording", async () => {
    await expect(
      runCommand(["voice", "transcribe", clip, "--language", "de"], register),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
