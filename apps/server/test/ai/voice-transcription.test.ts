import { Buffer } from "node:buffer";
import { setAiServiceSelection } from "@bb/db";
import { describe, expect, it, vi } from "vitest";
import {
  resolveVoiceTranscriptionEnabled,
  transcribeVoiceInput,
} from "../../src/services/ai/voice-transcription.js";
import { registerFakeAiService } from "../helpers/ai-services.js";
import { withTestHarness, type TestAppHarness } from "../helpers/test-app.js";

function voiceFile(size = 5): File {
  return new File([Buffer.alloc(size, 1)], "prompt.webm", {
    type: "audio/webm",
  });
}

function registerCodexVoice(
  harness: TestAppHarness,
  transcribe: (audio: File) => Promise<string>,
) {
  return registerFakeAiService(harness.deps.aiServices, {
    id: "codex",
    pluginId: "provider-codex",
    builtin: true,
    transcribe,
  });
}

async function postVoice(
  harness: TestAppHarness,
  file: File,
  prompt?: string,
  language?: string | File,
): Promise<Response> {
  const form = new FormData();
  form.set("file", file);
  if (prompt !== undefined) form.set("prompt", prompt);
  if (language !== undefined) form.set("language", language);
  return harness.app.request("/api/v1/system/voice-transcription", {
    body: form,
    method: "POST",
  });
}

describe("voice transcription", () => {
  it("rejects empty and oversized audio before calling a service", async () => {
    await withTestHarness({}, async (harness) => {
      const codex = registerCodexVoice(harness, async () => "unused");

      const empty = await postVoice(harness, voiceFile(0));
      expect(empty.status).toBe(400);
      await expect(empty.json()).resolves.toMatchObject({
        code: "invalid_request",
        message: "Audio file must not be empty",
      });
      const huge = await postVoice(harness, voiceFile(25 * 1024 * 1024 + 1));
      expect(huge.status).toBe(400);
      expect(codex.transcribeCalls).toHaveLength(0);
    });
  });

  it("passes the audio file and trimmed hint to the selected service", async () => {
    await withTestHarness({}, async (harness) => {
      const codex = registerCodexVoice(harness, async () => "  hello there \n");

      const response = await postVoice(harness, voiceFile(), "  bb, Codex  ");
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ text: "hello there" });
      expect(codex.transcribeCalls).toHaveLength(1);
      expect(codex.transcribeCalls[0]?.audio.name).toBe("prompt.webm");
      expect(codex.transcribeCalls[0]?.options.hint).toBe("bb, Codex");
    });
  });

  it("sends the same request for auto as for an omitted language", async () => {
    await withTestHarness({}, async (harness) => {
      const codex = registerCodexVoice(harness, async () => "hi");
      const draft = "Please review the onboarding flow";

      await postVoice(harness, voiceFile(), draft);
      await postVoice(harness, voiceFile(), draft, "auto");
      await postVoice(harness, voiceFile(), undefined, "auto");

      expect(
        codex.transcribeCalls.map(({ options: { hint, languages } }) => ({
          hint,
          languages,
        })),
      ).toEqual([
        { hint: draft, languages: [] },
        { hint: draft, languages: [] },
        { hint: null, languages: [] },
      ]);
    });
  });

  it("asks for Russian with English terms and ends the draft context with a Russian sample", async () => {
    await withTestHarness({}, async (harness) => {
      const codex = registerCodexVoice(harness, async () => "привет");

      await postVoice(harness, voiceFile(), " Review the flow ", "ru");
      await postVoice(harness, voiceFile(), undefined, "ru");

      const [withDraft, empty] = codex.transcribeCalls;
      expect(withDraft?.options.languages).toEqual(["ru", "en"]);
      expect(withDraft?.options.hint).toMatch(
        /^Review the flow\n[А-Яа-я].*pull request\.$/u,
      );
      expect(withDraft?.options.hint).toBe(
        `Review the flow\n${empty?.options.hint}`,
      );
    });
  });

  it("asks for English only", async () => {
    await withTestHarness({}, async (harness) => {
      const codex = registerCodexVoice(harness, async () => "hi");
      await postVoice(harness, voiceFile(), "Проверь это", "en");
      expect(codex.transcribeCalls[0]?.options.languages).toEqual(["en"]);
      expect(codex.transcribeCalls[0]?.options.hint).toMatch(
        /^Проверь это\n[\x20-\x7e]+$/u,
      );
    });
  });

  it("rejects an unknown language before calling a service", async () => {
    await withTestHarness({}, async (harness) => {
      const codex = registerCodexVoice(harness, async () => "unused");
      for (const language of ["de", "", voiceFile()]) {
        const response = await postVoice(
          harness,
          voiceFile(),
          undefined,
          language,
        );
        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({
          code: "invalid_request",
          message: "language must be one of auto, ru, en",
        });
      }
      expect(codex.transcribeCalls).toHaveLength(0);
    });
  });

  it("maps outcomes to API errors", async () => {
    await withTestHarness({}, async (harness) => {
      await expect(
        transcribeVoiceInput(harness.deps, {
          file: voiceFile(),
          language: "auto",
          signal: new AbortController().signal,
        }),
      ).rejects.toMatchObject({
        status: 501,
        body: { code: "not_configured" },
      });

      registerCodexVoice(harness, async () => {
        throw new Error("Codex rejected the audio");
      });
      await expect(
        transcribeVoiceInput(harness.deps, {
          file: voiceFile(),
          language: "auto",
          signal: new AbortController().signal,
        }),
      ).rejects.toMatchObject({
        status: 502,
        body: { code: "provider_rpc_error" },
      });

      setAiServiceSelection(harness.deps.db, "voice", { mode: "off" });
      await expect(
        transcribeVoiceInput(harness.deps, {
          file: voiceFile(),
          language: "auto",
          signal: new AbortController().signal,
        }),
      ).rejects.toMatchObject({ status: 501 });
    });
  });

  it("aborts the service's signal when the request is cancelled", async () => {
    await withTestHarness({}, async (harness) => {
      const controller = new AbortController();
      let serviceSignal: AbortSignal | undefined;
      registerFakeAiService(harness.deps.aiServices, {
        id: "codex",
        pluginId: "provider-codex",
        builtin: true,
        transcribe: (_audio, { signal }) => {
          serviceSignal = signal;
          return new Promise<string>(() => undefined);
        },
      });

      const pending = transcribeVoiceInput(harness.deps, {
        file: voiceFile(),
        language: "auto",
        signal: controller.signal,
      });
      await vi.waitFor(() => expect(serviceSignal).toBeDefined());
      controller.abort();

      await expect(pending).rejects.toMatchObject({
        status: 400,
        body: { code: "cancelled" },
      });
      expect(serviceSignal?.aborted).toBe(true);
    });
  });

  it("enables the microphone only when the voice task has a ready service", async () => {
    await withTestHarness({}, async (harness) => {
      expect(resolveVoiceTranscriptionEnabled(harness.deps)).toBe(false);
      registerCodexVoice(harness, async () => "hi");
      await harness.deps.aiServices.status({
        pluginId: "provider-codex",
        serviceId: "codex",
      });
      expect(resolveVoiceTranscriptionEnabled(harness.deps)).toBe(true);
      setAiServiceSelection(harness.deps.db, "voice", { mode: "off" });
      expect(resolveVoiceTranscriptionEnabled(harness.deps)).toBe(false);
    });
  });
});
