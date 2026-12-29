import {
  Hosts,
  Interactions,
  Providers,
  Storage,
  System,
  Threads,
} from "@get-bb/plugin";
import { AiServices } from "@get-bb/plugin/experimental";
import { definePlugin } from "@get-bb/plugin/server";
import { CodexAi } from "./src/ai/host-contract.js";
import { createCodexAiService } from "./src/ai-service.js";
import { registerAsyncQuestions } from "./src/async-questions.js";
import { codexExtensionKinds } from "./src/extension-kinds.js";
import { CODEX_NATIVE_ROOTS_DECLARATION } from "./src/native-roots.js";
import {
  contextWindowOverridesSettingSchema,
  contextWindowPresetsSettingSchema,
  contextWindowProviderOptions,
} from "./src/context-window-overrides.js";
import { UsageSource } from "./src/usage-contract.js";
import { createUsageSource } from "./src/usage-source.js";

export default definePlugin({
  inject: [CodexAi, Hosts, Interactions, Providers, Storage, System, Threads],
  optional: [AiServices],
  provides: [UsageSource],
  settings: {
    memoryEnabled: {
      type: "boolean",
      label: "Codex memory",
      description:
        "Allow Codex to recall existing memories and generate new memories from bb threads.",
      default: true,
      live: true,
    },
    subagentsDisabled: {
      type: "boolean",
      label: "Disable provider subagents",
      description:
        "Prevent Codex from starting native subagents so agents use bb for delegation.",
      default: false,
      live: true,
    },
    contextWindowOverrides: {
      type: "string",
      label: "Per-thread context windows",
      description:
        "A JSON object keyed by bb thread id whose entries set model, contextWindow and an optional autoCompactTokenLimit, or null to keep that thread on the Codex defaults. An entry also covers the thread's forks and takes precedence over a preset entry. It applies only while the thread runs that model; every other thread keeps the Codex defaults.",
      multiline: true,
      schema: contextWindowOverridesSettingSchema,
      default: "",
      live: true,
    },
    contextWindowPresets: {
      type: "string",
      label: "Context windows by dispatch preset",
      description:
        "A JSON object keyed by Tasks preset id, with the same entries. An entry covers threads that Tasks started from that preset (bb tasks dispatch or bb tasks preset spawn) and their forks, while they run that model. A thread started from another preset keeps the Codex defaults.",
      multiline: true,
      schema: contextWindowPresetsSettingSchema,
      default: "",
      live: true,
    },
  },
  apply(ctx) {
    ctx.provide(UsageSource, createUsageSource(ctx));
    ctx.inject([AiServices], ({ aiServices }) => {
      aiServices.register(createCodexAiService(ctx));
    });
    registerAsyncQuestions(ctx);

    ctx.providers.register({
      id: "codex",
      displayName: "Codex",
      icon: "./icons/codex.svg",
      strings: {
        signInHint: "Run `codex` on the machine to sign in.",
        expiredHint: "Your Codex session expired. Run `codex`, then reload.",
        installUrl: "https://developers.openai.com/codex/cli",
        brandPrefix: "GPT-",
      },
      models: { scope: "host" },
      ...CODEX_NATIVE_ROOTS_DECLARATION,
      maintenance: { health: true, usage: true, installation: true },
      capabilities: {
        supportsServiceTier: true,
        supportsNativeUserQuestion: false,
        fork: "checkpoint",
        supportsManualCompaction: true,
        supportsThreadArchive: true,
        supportsThreadRename: true,
        permissionModes: ["accept-edits", "auto", "full"],
        reasoningLevels: [
          "none",
          "low",
          "medium",
          "high",
          "xhigh",
          "max",
          "ultra",
        ],
      },
      reasoningLevels: [
        { id: "none", label: "None" },
        { id: "low", label: "Low" },
        { id: "medium", label: "Medium" },
        { id: "high", label: "High" },
        { id: "xhigh", label: "Extra High" },
        { id: "max", label: "Max" },
        {
          id: "ultra",
          label: "Ultra",
          description: "Max effort plus automatic task delegation.",
        },
        {
          id: "persistent",
          label: "Persistent",
          experimental_icon: "Infinity",
          description: "Keep working on long-running tasks",
        },
      ],
      serviceTiers: [
        { id: "default", label: "Default" },
        { id: "fast", label: "Fast" },
        {
          id: "ultrafast",
          label: "Ultrafast",
          experimental_icon: "provider-codex/ultrafast",
        },
      ],
      composerActions: ["plan", "goal"],
      internal_DO_NOT_USE_guidedSignIn: true,
      deriveProviderOptions(context) {
        return {
          memoryEnabled: context.settings.memoryEnabled !== false,
          providerSubagentsEnabled: context.settings.subagentsDisabled !== true,
          ...contextWindowProviderOptions({
            overridesValue: context.settings.contextWindowOverrides,
            presetsValue: context.settings.contextWindowPresets,
            lineage: context.experimental_lineage,
            model: context.model,
          }),
        };
      },
      extensionKinds: codexExtensionKinds,
    });
  },
});
