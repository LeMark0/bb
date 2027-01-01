import { z } from "zod";

export const VOICE_LANGUAGES = ["auto", "ru", "en"] as const;
export const voiceLanguageSchema = z.enum(VOICE_LANGUAGES);
export type VoiceLanguage = z.infer<typeof voiceLanguageSchema>;
