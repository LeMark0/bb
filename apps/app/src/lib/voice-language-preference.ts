import { voiceLanguageSchema, type VoiceLanguage } from "@bb/domain";
import { withLocalStorage } from "./browser-storage";
import {
  createSyncedPreferenceAtom,
  type LastKnownPreferenceStore,
} from "./ui-preferences/synced-preference-atom";

const LAST_KNOWN_KEY = "bb.voiceInput.language";

const lastKnown: LastKnownPreferenceStore<VoiceLanguage> = {
  read: () =>
    withLocalStorage(
      (storage) =>
        voiceLanguageSchema.safeParse(storage.getItem(LAST_KNOWN_KEY)).data ??
        null,
      null,
    ),
  write: (value) =>
    withLocalStorage(
      (storage) => storage.setItem(LAST_KNOWN_KEY, value),
      undefined,
    ),
};

export const voiceLanguageAtom = createSyncedPreferenceAtom(
  "voiceInput.language",
  lastKnown,
);

export const VOICE_LANGUAGE_LABEL = "Dictation language";

export const VOICE_LANGUAGE_HINT =
  "Tells the transcription service what you speak. bb cloud treats it as a hint and may still pick another language.";

export interface VoiceLanguageOption {
  value: VoiceLanguage;
  title: string;
  description: string;
}

const AUTO_OPTION: VoiceLanguageOption = {
  value: "auto",
  title: "Auto",
  description: "Detect the language",
};

export const VOICE_LANGUAGE_OPTIONS: readonly VoiceLanguageOption[] = [
  {
    value: "ru",
    title: "Russian",
    description: "Russian with English terms",
  },
  { value: "en", title: "English", description: "English only" },
  AUTO_OPTION,
];

export function voiceLanguageOption(value: VoiceLanguage): VoiceLanguageOption {
  return (
    VOICE_LANGUAGE_OPTIONS.find((option) => option.value === value) ??
    AUTO_OPTION
  );
}
