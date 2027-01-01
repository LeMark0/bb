import type { VoiceLanguage } from "@bb/domain";
import type { LoggedWorkSessionDeps } from "../../types.js";
import { ApiError } from "../../errors.js";
import { isAiTaskAvailable, runAiTask } from "./ai-tasks.js";

interface TranscribeVoiceInputArgs {
  file: File;
  language: VoiceLanguage;
  prompt?: string;
  signal: AbortSignal;
}

interface VoiceLanguageGuide {
  languages: readonly string[];
  sample: string | null;
}

/** Samples go last, so a service that trims a long hint drops draft text first. */
const VOICE_LANGUAGE_GUIDES: Record<VoiceLanguage, VoiceLanguageGuide> = {
  auto: { languages: [], sample: null },
  ru: {
    languages: ["ru", "en"],
    sample:
      "Давай проверим feature flag, обновим README и посмотрим pull request.",
  },
  en: {
    languages: ["en"],
    sample:
      "Let's check the feature flag, update the README and review the pull request.",
  },
};

const VOICE_TRANSCRIPTION_MAX_BYTES = 25 * 1024 * 1024;

export function resolveVoiceTranscriptionEnabled(
  deps: LoggedWorkSessionDeps,
): boolean {
  return isAiTaskAvailable(deps, "voice");
}

function buildHint(
  prompt: string | undefined,
  sample: string | null,
): string | null {
  const parts = [prompt?.trim() ?? "", sample ?? ""].filter(
    (part) => part.length > 0,
  );
  return parts.length > 0 ? parts.join("\n") : null;
}

export async function transcribeVoiceInput(
  deps: LoggedWorkSessionDeps,
  args: TranscribeVoiceInputArgs,
): Promise<string> {
  if (args.file.size === 0) {
    throw new ApiError(400, "invalid_request", "Audio file must not be empty");
  }
  if (args.file.size > VOICE_TRANSCRIPTION_MAX_BYTES) {
    throw new ApiError(400, "invalid_request", "Audio file exceeds 25MB limit");
  }

  const { languages, sample } = VOICE_LANGUAGE_GUIDES[args.language];
  const hint = buildHint(args.prompt, sample);
  const outcome = await runAiTask(deps, {
    task: "voice",
    label: "Voice transcription",
    signal: args.signal,
    call: (service, signal) => {
      if (service.transcribe === null) {
        throw new Error("This service does not transcribe audio");
      }
      return service.transcribe(args.file, { signal, hint, languages });
    },
    accept: (raw) => (typeof raw === "string" ? raw.trim() : null),
  });
  if (outcome.ok) {
    return outcome.value;
  }
  switch (outcome.reason) {
    case "off":
    case "unavailable":
      throw new ApiError(501, "not_configured", outcome.message);
    case "timeout":
      throw new ApiError(
        504,
        "transcription_timeout",
        "Voice transcription timed out",
        true,
      );
    case "failed":
      throw new ApiError(502, "provider_rpc_error", outcome.message);
    case "cancelled":
      throw new ApiError(400, "cancelled", "Voice transcription was cancelled");
  }
}
