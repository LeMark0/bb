// @vitest-environment jsdom

import { createStore } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

beforeEach(() => vi.resetModules());
afterEach(() => window.localStorage.clear());

it.each([
  ["ru", "ru"],
  ["de", "auto"],
  [null, "auto"],
])(
  "starts from the last known choice %s as %s before the server answers",
  async (stored, expected) => {
    if (stored !== null)
      window.localStorage.setItem("bb.voiceInput.language", stored);
    const { voiceLanguageAtom } = await import("./voice-language-preference");
    expect(createStore().get(voiceLanguageAtom)).toBe(expected);
  },
);
