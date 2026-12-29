import { flattenPromptInputGroups, type PromptInput } from "@bb/domain";

export interface PromptWithProgress {
  input: PromptInput[];
  inputGroups?: PromptInput[][];
  progressSenders?: string[];
}

export function ownInputOf(prompt: PromptWithProgress): PromptInput[] {
  return prompt.progressSenders === undefined ||
    prompt.inputGroups === undefined
    ? prompt.input
    : flattenPromptInputGroups(
        prompt.inputGroups.slice(prompt.progressSenders.length),
      );
}
