import { afterEach, expect, it, vi } from "vitest";
import { transcribeVoiceInput } from "./api";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["auto", null],
  ["ru", "ru"],
  ["en", "en"],
] as const)("sends %s as language=%s", async (language, sent) => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ text: "ok" }));
  vi.stubGlobal("fetch", fetchMock);
  await transcribeVoiceInput({
    file: new File(["audio"], "recording.webm", { type: "audio/webm" }),
    language,
    prompt: " draft ",
  });
  const body: FormData = fetchMock.mock.calls[0]?.[1].body;
  expect(body.get("language")).toBe(sent);
  expect(body.get("prompt")).toBe("draft");
});
