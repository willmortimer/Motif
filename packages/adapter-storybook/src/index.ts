import { registerStorybookAdapters } from "./register.ts";

export {
  adaptStorybookCsf,
  evaluateStoryOutput,
  isCsfStoryObject,
  type CsfStoryObject,
} from "@motif/renderer";
export { STORYBOOK_CSF_ADAPTER_ID, type StorybookCsfAdapterId } from "./ids.ts";
export {
  defineStorybookCsfDesign,
  type DefineStorybookCsfDesignOptions,
} from "./define-csf-design.ts";
export {
  composePortableStory,
  type ComposePortableStoryOptions,
  type PortableStoryMeta,
  type PortableStoryObject,
} from "./portable-story.ts";
export { registerStorybookAdapters } from "./register.ts";

registerStorybookAdapters();
