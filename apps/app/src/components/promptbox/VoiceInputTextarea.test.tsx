// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import { transcribeVoiceInput } from "@/lib/api";
import { voiceLanguageAtom } from "@/lib/voice-language-preference";
import { VoiceInputTextarea } from "./VoiceInputTextarea";

vi.mock("@/lib/api", () => ({
  transcribeVoiceInput: vi.fn().mockResolvedValue({ text: "Words" }),
}));

class Recorder {
  static isTypeSupported = () => true;
  mimeType = "audio/webm";
  state = "inactive";
  ondataavailable = (_event: { data: Blob }) => {};
  onstop = () => {};
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable({ data: new Blob(["recorded audio"]) });
    this.onstop();
  }
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  getDefaultStore().set(voiceLanguageAtom, "auto");
});

it("dictates into a plain text field in the chosen language", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("MediaRecorder", Recorder);
  vi.stubGlobal("navigator", {
    mediaDevices: Object.assign(new EventTarget(), {
      enumerateDevices: vi.fn().mockResolvedValue([]),
      getUserMedia: vi.fn().mockResolvedValue({
        getTracks: () => [{ stop: vi.fn() }],
        getAudioTracks: () => [],
      }),
    }),
  });
  getDefaultStore().set(voiceLanguageAtom, "ru");
  const onValueChange = vi.fn();
  render(<VoiceInputTextarea value="" onValueChange={onValueChange} />);
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Start voice input" })),
  );
  vi.advanceTimersByTime(1500);
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Stop and add text" })),
  );
  expect(transcribeVoiceInput).toHaveBeenCalledWith(
    expect.objectContaining({ language: "ru" }),
  );
  expect(onValueChange).toHaveBeenCalledWith("Words");
});
