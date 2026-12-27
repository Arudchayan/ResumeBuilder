import { normalizeTemplateId, normalizeThemeId, parseResumeDraft, type ResumeDocument } from "../schema/resume.js";
import { getDefaultSectionOrder } from "../schema/sections.js";

export type ResumeCommand =
  | { type: "setField"; path: string; value: unknown }
  | { type: "setDocument"; document: ResumeDocument }
  | { type: "setPhoto"; dataUrl: string }
  | { type: "addArrayItem"; key: ArrayKey; item: unknown }
  | { type: "removeArrayItem"; key: ArrayKey; index: number }
  | { type: "updateArrayItem"; key: ArrayKey; index: number; item: unknown };

export type ArrayKey =
  | "links"
  | "jobs"
  | "projects"
  | "certs"
  | "edus"
  | "languages"
  | "publications"
  | "awards";

const sections = new Set(getDefaultSectionOrder());

/** Per-array growth caps, mirrored by the schema. */
export const ARRAY_CAPS: Record<ArrayKey, number> = {
  links: 50,
  jobs: 50,
  projects: 50,
  certs: 50,
  edus: 20,
  languages: 30,
  publications: 50,
  awards: 50,
};

function isValidIndex(arr: unknown[], index: number) {
  return Number.isInteger(index) && index >= 0 && index < arr.length;
}

// Only edit fields exposed by the editor. Nested writes replace their parent
// object, so an earlier undo snapshot never observes a later edit.
function setField(draft: ResumeDocument, path: string, value: unknown): boolean {
  switch (path) {
    case "draftTitle":
      if (typeof value !== "string" || value.length > 120 || draft.draftTitle === value) return false;
      draft.draftTitle = value;
      return true;
    case "photo.dataUrl":
      // Non-empty photos must go through the validated upload command.
      if (value !== "" || !draft.photo.dataUrl) return false;
      draft.photo = { ...draft.photo, dataUrl: "" };
      return true;
    case "name":
    case "headline":
    case "summary":
      if (typeof value !== "string" || draft[path] === value) return false;
      draft[path] = value;
      return true;
    case "template": {
      const template = normalizeTemplateId(value);
      if (value !== template || draft.template === template) return false;
      draft.template = template;
      return true;
    }
    case "theme": {
      const theme = normalizeThemeId(value);
      if (value !== theme || draft.theme === theme) return false;
      draft.theme = theme;
      return true;
    }
    case "skills":
    case "sectionOrder":
      if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) return false;
      if (path === "sectionOrder" && (value.length > 64 || value.some((id) => !sections.has(id)))) return false;
      if (isDeepEqual(draft[path], value)) return false;
      draft[path] = [...value];
      return true;
    case "photo.enabled":
      if (typeof value !== "boolean" || draft.photo.enabled === value) return false;
      draft.photo = { ...draft.photo, enabled: value };
      return true;
    case "photo.url":
      if (typeof value !== "string" || draft.photo.url === value) return false;
      draft.photo = { ...draft.photo, url: value };
      return true;
  }
  if (path.startsWith("contact.")) {
    const key = path.slice("contact.".length);
    if (key !== "location" && key !== "phone" && key !== "email") return false;
    if (typeof value !== "string" || draft.contact[key] === value) return false;
    draft.contact = { ...draft.contact, [key]: value };
    return true;
  }
  if (path.startsWith("sectionVisibility.")) {
    const key = path.slice("sectionVisibility.".length);
    if (!sections.has(key) || typeof value !== "boolean" || draft.sectionVisibility[key] === value) return false;
    draft.sectionVisibility = { ...draft.sectionVisibility, [key]: value };
    return true;
  }
  return false;
}

function isDeepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export function applyCommand(doc: ResumeDocument, command: ResumeCommand): ResumeDocument {
  const draft = { ...doc };
  let mutated = false;
  switch (command.type) {
    case "setField":
      mutated = setField(draft, command.path, command.value);
      break;
    case "setPhoto": {
      const photo = draft.photo ?? { enabled: false, url: "", dataUrl: "" };
      if (photo.dataUrl !== command.dataUrl || !photo.enabled) {
        draft.photo = { ...photo, dataUrl: command.dataUrl, enabled: true };
        mutated = true;
      }
      break;
    }
    case "setDocument": {
      const incoming = command.document as unknown as Record<string, unknown>;
      const target = draft as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(incoming)) {
        if (key === "draftTitle") {
          if (setField(draft, key, value)) mutated = true;
          continue;
        }
        if (key === "updatedAt" || key === "id" || !Object.hasOwn(doc, key)) continue;
        if (isDeepEqual(target[key], value)) continue;
        target[key] = structuredClone(value);
        mutated = true;
      }
      break;
    }
    case "addArrayItem":
    case "removeArrayItem":
    case "updateArrayItem": {
      const { key } = command;
      if (!Object.hasOwn(ARRAY_CAPS, key)) break;
      const arr = doc[key];
      if (command.type === "addArrayItem" && arr.length >= ARRAY_CAPS[key]) break;
      if (command.type !== "addArrayItem" && !isValidIndex(arr, command.index)) break;
      const next: unknown[] = [...arr];
      if (command.type === "removeArrayItem") {
        next.splice(command.index, 1);
      } else {
        // Validate and copy only the incoming row, never the portrait or
        // unrelated jobs. Command payloads may be mutated by their callers.
        let item;
        try {
          item = parseResumeDraft({ [key]: [command.item] })[key][0];
        } catch {
          break;
        }
        if (command.type === "addArrayItem") next.push(item);
        else {
          if (isDeepEqual(arr[command.index], item)) break;
          next[command.index] = item;
        }
      }
      return { ...doc, [key]: next, updatedAt: Date.now() };
    }
    default: {
      const _exhaustive: never = command;
      void _exhaustive;
      break;
    }
  }
  // No-op commands return the original reference so history can skip them.
  if (!mutated) return doc;
  draft.updatedAt = Date.now();
  return draft;
}

export function ensureSectionOrder(doc: ResumeDocument): string[] {
  // Preserve recognizable user ordering and append missing sections once.
  const order = new Set(doc.sectionOrder?.filter((id) => sections.has(id)));
  for (const id of sections) order.add(id);
  return [...order];
}
