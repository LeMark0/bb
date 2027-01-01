import { outputJson } from "../command-result.js";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { VOICE_LANGUAGES, type VoiceLanguage } from "@bb/domain";
import { Command, Option } from "commander";
import { action } from "../action.js";
import { createCliBbSdk } from "../client.js";

interface VoiceTranscribeOptions {
  json?: boolean;
  language: VoiceLanguage;
  prompt?: string;
  type?: string;
}

export function registerVoiceCommands(
  program: Command,
  getUrl: () => string,
): void {
  const voice = program.command("voice").description("Voice input utilities");
  voice
    .command("transcribe <file>")
    .description("Transcribe an audio file with BB's configured voice service")
    .option("--prompt <text>", "Optional transcription context")
    .addOption(
      new Option(
        "--language <language>",
        "Spoken language: auto detects it, ru is Russian with English terms",
      )
        .choices(VOICE_LANGUAGES)
        .default("auto"),
    )
    .option("--type <mime>", "Audio MIME type", "audio/webm")
    .option("--json", "Print machine-readable JSON output")
    .action(
      action(async (path: string, opts: VoiceTranscribeOptions) => {
        const bytes = await readFile(path);
        const blob = new File([bytes], basename(path), {
          type: opts.type ?? "audio/webm",
        });
        const result = await createCliBbSdk(getUrl()).system.transcribeVoice({
          file: blob,
          language: opts.language,
          ...(opts.prompt ? { prompt: opts.prompt } : {}),
        });
        if (outputJson(opts, result)) return;
        console.log(result.text);
      }),
    );
}
