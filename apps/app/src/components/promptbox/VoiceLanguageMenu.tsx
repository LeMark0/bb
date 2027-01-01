import {
  useId,
  type ComponentProps,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { useAtom, useAtomValue } from "jotai";
import { Button } from "@bb/shared-ui/button";
import { COARSE_POINTER_ICON_SIZE_CLASS } from "@bb/shared-ui/coarse-pointer-sizing";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@bb/shared-ui/dropdown-menu";
import { useIsCompactViewport } from "@bb/shared-ui/hooks/use-compact-viewport";
import { Icon } from "@bb/shared-ui/icon";
import { cn } from "@bb/shared-ui/lib/utils";
import { isLastInputKeyboard } from "@bb/shared-ui/overlay-trigger";
import { Tooltip, TooltipContent, TooltipTrigger } from "@bb/shared-ui/tooltip";
import {
  VOICE_LANGUAGE_HINT,
  VOICE_LANGUAGE_LABEL,
  VOICE_LANGUAGE_OPTIONS,
  voiceLanguageAtom,
  voiceLanguageOption,
  type VoiceLanguageOption,
} from "@/lib/voice-language-preference";

const ITEM_CLASS = "flex items-start justify-between gap-3";

const ARROW_STEPS: Readonly<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

function focusCheckedRadio(group: HTMLElement): void {
  group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
}

function VoiceLanguageItemContent({
  option,
  selected,
}: {
  option: VoiceLanguageOption;
  selected: boolean;
}) {
  return (
    <>
      <span className="flex min-w-0 flex-col">
        <span className="font-medium">{option.title}</span>
        <span>{option.description}</span>
      </span>
      <Icon
        name="Check"
        aria-hidden
        className={cn(COARSE_POINTER_ICON_SIZE_CLASS, !selected && "opacity-0")}
      />
    </>
  );
}

export function VoiceLanguageMenuTrigger(
  props: ComponentProps<typeof DropdownMenuTrigger>,
) {
  const isCompact = useIsCompactViewport();
  return (
    <DropdownMenuTrigger
      {...props}
      {...(isCompact ? { "aria-haspopup": "dialog" as const } : {})}
    />
  );
}

export function VoiceLanguageMenuItems({ hintId }: { hintId?: string }) {
  const [language, setLanguage] = useAtom(voiceLanguageAtom);
  const isCompact = useIsCompactViewport();

  if (!isCompact) {
    return VOICE_LANGUAGE_OPTIONS.map((option) => (
      <DropdownMenuItem
        key={option.value}
        role="menuitemradio"
        aria-checked={option.value === language}
        textValue={option.title}
        onSelect={() => setLanguage(option.value)}
        className={ITEM_CLASS}
      >
        <VoiceLanguageItemContent
          option={option}
          selected={option.value === language}
        />
      </DropdownMenuItem>
    ));
  }

  const handleFocus = (event: FocusEvent<HTMLDivElement>) => {
    const group = event.currentTarget;
    if (!isLastInputKeyboard() || group.contains(event.relatedTarget)) return;
    focusCheckedRadio(group);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const group = event.currentTarget;
    if (event.key === "Tab") {
      event.preventDefault();
      focusCheckedRadio(group);
      return;
    }
    const step = ARROW_STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const count = VOICE_LANGUAGE_OPTIONS.length;
    const current = VOICE_LANGUAGE_OPTIONS.findIndex(
      (option) => option.value === language,
    );
    const next = (current + step + count) % count;
    const option = VOICE_LANGUAGE_OPTIONS[next];
    if (option === undefined) return;
    setLanguage(option.value);
    group.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={VOICE_LANGUAGE_LABEL}
      aria-describedby={hintId}
      onFocus={handleFocus}
      onKeyDown={handleKeyDown}
      className="flex flex-col gap-0.5"
    >
      {VOICE_LANGUAGE_OPTIONS.map((option) => {
        const selected = option.value === language;
        return (
          <DropdownMenuItem
            key={option.value}
            asChild
            role="radio"
            aria-checked={selected}
            onSelect={() => setLanguage(option.value)}
            className={ITEM_CLASS}
          >
            <button type="button" tabIndex={selected ? 0 : -1}>
              <VoiceLanguageItemContent option={option} selected={selected} />
            </button>
          </DropdownMenuItem>
        );
      })}
    </div>
  );
}

export function VoiceLanguageMenu({
  disabled,
  ...props
}: {
  disabled: boolean;
  "data-promptbox-expanded-only"?: string;
}) {
  const language = useAtomValue(voiceLanguageAtom);
  const hintId = useId();
  const label = `${VOICE_LANGUAGE_LABEL}: ${voiceLanguageOption(language).title}`;

  return (
    <DropdownMenu modal={false}>
      <Tooltip>
        <TooltipTrigger asChild>
          <VoiceLanguageMenuTrigger asChild>
            <Button
              {...props}
              type="button"
              variant="ghost"
              size="sm"
              aria-label={label}
              disabled={disabled}
              className={cn(
                "h-8 min-w-8 px-1.5 text-xs max-md:pointer-coarse:h-10 max-md:pointer-coarse:min-w-10 max-md:pointer-coarse:text-sm",
                language === "auto" &&
                  "text-muted-foreground hover:text-foreground data-[state=open]:text-foreground",
              )}
            >
              {language === "auto" ? (
                <Icon name="Globe" className="size-4" />
              ) : (
                language.toUpperCase()
              )}
            </Button>
          </VoiceLanguageMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        align="end"
        side="top"
        className="w-64"
        mobileTitle={VOICE_LANGUAGE_LABEL}
        aria-describedby={hintId}
      >
        <DropdownMenuLabel className="text-foreground">
          {VOICE_LANGUAGE_LABEL}
        </DropdownMenuLabel>
        <VoiceLanguageMenuItems hintId={hintId} />
        <p id={hintId} className="px-2 py-1.5 text-xs">
          {VOICE_LANGUAGE_HINT}
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
