// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { TooltipProvider } from "@bb/shared-ui/tooltip";
import { getDefaultStore } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import { voiceLanguageAtom } from "@/lib/voice-language-preference";
import { VoiceInputButton } from "./VoiceInputButton";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  getDefaultStore().set(voiceLanguageAtom, "auto");
});

function renderMicrophone(disabled = false) {
  const record = vi.fn();
  render(
    <TooltipProvider>
      <VoiceInputButton
        warning={null}
        aria-label="Start voice input"
        data-promptbox-expanded-only=""
        disabled={disabled}
        onClick={record}
      >
        Mic
      </VoiceInputButton>
    </TooltipProvider>,
  );
  return record;
}

function stubViewport(compact: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: compact && query.includes("max-width"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

it("switches language from the desktop menu without recording", async () => {
  stubViewport(false);
  const record = renderMicrophone();
  const auto = screen.getByRole("button", { name: "Dictation language: Auto" });
  expect(auto.textContent).toBe("");
  expect(auto.getAttribute("aria-haspopup")).toBe("menu");
  fireEvent.keyDown(auto, { key: "Enter" });

  const menu = within(await screen.findByRole("menu"));
  expect(menu.getAllByRole("menuitemradio")).toHaveLength(3);
  expect(
    menu.getByRole("menuitemradio", { checked: true }).textContent,
  ).toContain("Auto");
  fireEvent.click(menu.getByRole("menuitemradio", { name: /^Russian/ }));

  const chosen = await screen.findByRole("button", {
    name: "Dictation language: Russian",
  });
  expect(chosen.textContent).toBe("RU");
  expect(record).not.toHaveBeenCalled();
});

it("is a radio group in a dialog on compact screens, where arrows choose and a press closes", async () => {
  stubViewport(true);
  const record = renderMicrophone();
  const trigger = screen.getByRole("button", {
    name: "Dictation language: Auto",
  });
  expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
  fireEvent.click(trigger);

  const dialog = within(
    await screen.findByRole("dialog", { name: "Dictation language" }),
  );
  const group = await dialog.findByRole("radiogroup", {
    name: "Dictation language",
    description: /bb cloud treats it as a hint/,
  });
  expect(screen.queryByRole("menuitemradio")).toBeNull();
  const [russian, english, auto] = within(group).getAllByRole("radio");
  if (!russian || !english || !auto) throw new Error("Missing choices");
  const expectChosen = (chosen: HTMLElement) => {
    for (const radio of [russian, english, auto]) {
      expect(radio.getAttribute("aria-checked")).toBe(String(radio === chosen));
      expect(radio.tabIndex).toBe(radio === chosen ? 0 : -1);
    }
  };
  expectChosen(auto);

  fireEvent.keyDown(trigger, { key: "Tab" });
  expect(document.activeElement).toBe(auto);
  for (const shiftKey of [false, true]) {
    fireEvent.keyDown(auto, { key: "Tab", shiftKey });
    expect(document.activeElement).toBe(auto);
  }
  fireEvent.keyDown(auto, { key: "ArrowDown" });
  expect(document.activeElement).toBe(russian);
  expectChosen(russian);
  fireEvent.keyDown(russian, { key: "ArrowDown" });
  expectChosen(english);
  expect(getDefaultStore().get(voiceLanguageAtom)).toBe("en");
  for (const shiftKey of [false, true]) {
    fireEvent.keyDown(english, { key: "Tab", shiftKey });
    expect(document.activeElement).toBe(english);
  }
  expect(trigger.getAttribute("aria-expanded")).toBe("true");

  fireEvent.click(russian);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(trigger.textContent).toBe("RU");
  expect(record).not.toHaveBeenCalled();
});

it("hides and disables together with its microphone", () => {
  renderMicrophone(true);
  for (const button of screen.getAllByRole<HTMLButtonElement>("button")) {
    expect(button.disabled).toBe(true);
    expect(button.hasAttribute("data-promptbox-expanded-only")).toBe(true);
  }
});
