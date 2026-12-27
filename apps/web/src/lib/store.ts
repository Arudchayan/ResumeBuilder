import { create } from "zustand";
import { toast } from "sonner";
import {
  applyCommand,
  blankResume,
  createHistory,
  DRAFT_LIST_LIMIT,
  dispatch,
  parseImportedResume,
  redo as redoHistory,
  undo as undoHistory,
  sampleResume,
  type HistoryState,
  type ResumeCommand,
  type ResumeDocument,
  type TemplateId,
} from "@resume/core";
import {
  IndexedDbStorage,
  DraftConflict,
  migrateLegacyDraft,
  newResumeId,
  type ResumeMeta,
} from "@resume/storage";
import { downloadBlob } from "@resume/export";

// Keep editing and switching documents possible when the browser blocks IDB.
class SessionLibrary {
  private docs = new Map<string, ResumeDocument>();

  async save(doc: ResumeDocument) {
    this.docs.set(doc.id, { ...doc, updatedAt: Date.now() });
  }

  async load(id: string) {
    return this.docs.get(id) ?? null;
  }

  async delete(id: string) {
    this.docs.delete(id);
  }

  async list(): Promise<ResumeMeta[]> {
    return [...this.docs.values()]
      .map(({ id, draftTitle, name, template, updatedAt }) => ({
        id, title: draftTitle?.trim() || name || "Untitled resume", template, updatedAt,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }
}

let library: IndexedDbStorage | SessionLibrary = new IndexedDbStorage();

type Screen = "gallery" | "editor";

const MAX_IMPORT_BYTES = 10_000_000;
const TYPING_WINDOW_MS = 1200;

/** Strip characters illegal in file names and cap length. */
export function sanitizeFilename(name: string, ext = ".json"): string {
  const base = (name || "resume").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim().slice(0, 80).trim();
  return `${base || "resume"}${ext}`;
}

function quotaMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/quota|storage.*full|NS_ERROR_DOM_QUOTA/i.test(msg)) {
    return "Browser storage is full — free space or export JSON backups, then retry.";
  }
  return `Save failed (${msg || "unknown error"}). Your edits are kept — retry shortly.`;
}

/** Map a command to its typing-coalescing key, or null when it must push history. */
function typingKey(cmd: ResumeCommand): string | null {
  if (cmd.type !== "setField" || typeof cmd.value !== "string") return null;
  if (["template", "theme", "photo.dataUrl"].includes(cmd.path)) return null;
  return cmd.path;
}

let lastTyping: { key: string; at: number } | null = null;
/** Any non-typing transition (undo/redo/open/load) ends the coalescing window. */
function resetTyping() {
  lastTyping = null;
}

interface AppState {
  ready: boolean;
  sessionOnly: boolean;
  screen: Screen;
  history: HistoryState;
  resumes: ResumeMeta[];
  activeSection: string;
  zoom: number;
  dirty: boolean;
  lastSaved: number | null;
  modal: "about" | "privacy" | "shortcuts" | null;
  bootstrap: () => Promise<void>;
  setScreen: (screen: Screen) => void;
  setActiveSection: (id: string) => void;
  setZoom: (zoom: number) => void;
  setModal: (modal: AppState["modal"]) => void;
  apply: (command: ResumeCommand) => void;
  undo: () => void;
  redo: () => void;
  startBlank: (template: TemplateId) => Promise<void>;
  startSample: (template: TemplateId) => Promise<void>;
  refreshLibrary: () => Promise<void>;
  openResume: (id: string) => Promise<void>;
  duplicateResume: (id: string) => Promise<void>;
  deleteResume: (id: string) => Promise<void>;
  saveNow: () => Promise<boolean>;
  importJsonFile: (file: File) => Promise<boolean>;
  exportJson: () => void;
}

export const useAppStore = create<AppState>((set, get) => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let saving: Promise<boolean> | undefined;
  let booting: Promise<void> | undefined;

  // All writes share one queue, including keyboard saves and navigation.
  // If the user types during a transaction, drain the newer revision before
  // allowing the editor to be replaced.
  const drain = async () => {
    while (get().dirty) {
      const doc = get().history.present;
      try {
        await library.save(doc);
      } catch (err) {
        if (err instanceof DraftConflict) {
          // Preserve the newer stored document and this tab's complete undo history.
          const id = newResumeId("recovered");
          const rekey = (item: ResumeDocument) => ({ ...item, id });
          const { past, present, future } = get().history;
          set({ history: { past: past.map(rekey), present: rekey(present), future: future.map(rekey) } });
          toast.warning("Another tab changed the original. Saving these edits as a separate draft.");
          continue;
        }
        toast.error(quotaMessage(err));
        return false;
      }
      if (get().history.present === doc) {
        set({ dirty: false, lastSaved: get().sessionOnly ? null : Date.now() });
      }
    }
    return true;
  };

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!saving) saving = drain().finally(() => { saving = undefined; });
    return saving;
  };

  const scheduleSave = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), 600);
  };

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", (event) => {
      if (get().dirty || get().sessionOnly && get().resumes.length > 0) {
        void flush();
        event.preventDefault();
        event.returnValue = true;
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void flush();
    });
  }

  const activate = (doc: ResumeDocument) => {
    resetTyping();
    set({
      history: createHistory(doc),
      screen: "editor",
      activeSection: "identity",
      dirty: false,
      lastSaved: get().sessionOnly ? null : doc.updatedAt,
    });
  };

  const create = async (doc: ResumeDocument) => {
    if (!(await flush())) return false;
    doc.updatedAt = Date.now();
    await library.save(doc);
    activate(doc);
    await get().refreshLibrary();
    return true;
  };

  const initialize = async () => {
    try {
      try {
        await migrateLegacyDraft();
      } catch {
        toast.error("Could not migrate your old draft. It will be retried next time.");
      }
      const resumes = await library.list();
      set({ resumes });
      if (resumes[0]) {
        try {
          const doc = await library.load(resumes[0].id);
          if (doc) activate(doc);
        } catch {
          toast.error("Could not open the latest draft. Your library is still available.");
        }
      }
    } catch {
      library = new SessionLibrary();
      set({ sessionOnly: true });
    } finally {
      set({ ready: true });
    }
  };

  return {
    sessionOnly: false,
    ready: false,
    screen: "gallery",
    history: createHistory(blankResume()),
    resumes: [],
    activeSection: "identity",
    zoom: 0.72,
    dirty: false,
    lastSaved: null,
    modal: null,

    bootstrap() {
      return booting ??= initialize();
    },

    async setScreen(screen) {
      if (!(await flush())) return;
      set({ screen });
    },
    setActiveSection(id) {
      set({ activeSection: id });
    },
    setZoom(zoom) {
      set({ zoom: Math.min(1.25, Math.max(0.2, zoom)) });
    },
    setModal(modal) {
      set({ modal });
    },

    apply(command) {
      if (command.type === "setField" && command.path === "skills" &&
          Array.isArray(command.value) && command.value.length > DRAFT_LIST_LIMIT &&
          command.value.length > get().history.present.skills.length) {
        toast.error(`A draft can contain up to ${DRAFT_LIST_LIMIT} skills.`);
        return;
      }
      if (command.type === "updateArrayItem" && command.key === "jobs") {
        const { sections } = command.item as ResumeDocument["jobs"][number];
        const previous = get().history.present.jobs[command.index]?.sections;
        if (sections.some(({ bullets }, i) => bullets.length > DRAFT_LIST_LIMIT &&
            bullets.length > (previous?.[i]?.bullets.length ?? 0))) {
          toast.error(`A job section can contain up to ${DRAFT_LIST_LIMIT} bullets.`);
          return;
        }
      }
      if (command.type === "setPhoto" &&
          !/^data:image\/(png|jpeg|webp);base64,/i.test(command.dataUrl)) {
        toast.error("Choose a PNG, JPG or WebP image.");
        return;
      }
      // Coalesce rapid keystrokes on the same field: mutate present without
      // pushing history, so typing a word is one undo step. A new edit
      // always invalidates the redo stack.
      const key = typingKey(command);
      const now = Date.now();
      if (key && lastTyping && lastTyping.key === key && now - lastTyping.at < TYPING_WINDOW_MS) {
        const h = get().history;
        const next = applyCommand(h.present, command);
        lastTyping = { key, at: now };
        if (next === h.present) return;
        set({ history: { ...h, present: next, future: [] }, dirty: true });
        scheduleSave();
        return;
      }
      const history = dispatch(get().history, command);
      lastTyping = key ? { key, at: now } : null;
      if (history === get().history) return;
      set({ history, dirty: true });
      scheduleSave();
    },

    undo() {
      const prev = get().history;
      const history = undoHistory(prev);
      resetTyping();
      if (history === prev) return;
      set({ history, dirty: true });
      scheduleSave();
    },

    redo() {
      const prev = get().history;
      const history = redoHistory(prev);
      resetTyping();
      if (history === prev) return;
      set({ history, dirty: true });
      scheduleSave();
    },

    async startBlank(template) {
      try {
        await create(blankResume({ template }));
      } catch (err) {
        toast.error(quotaMessage(err));
      }
    },

    async startSample(template) {
      try {
        await create({ ...sampleResume(), template, id: newResumeId("sample") });
      } catch (err) {
        toast.error(quotaMessage(err));
      }
    },

    async refreshLibrary() {
      try {
        set({ resumes: await library.list() });
      } catch (err) {
        console.error("Failed to refresh library", err);
      }
    },

    async openResume(id) {
      if (!(await flush())) return;
      try {
        const doc = await library.load(id);
        if (!doc) {
          toast.error("Resume not found — it may have been deleted in another tab.");
          set({ resumes: await library.list() });
          return;
        }
        activate(doc);
      } catch (err) {
        toast.error(`Could not open resume (${err instanceof Error ? err.message : "unknown error"}).`);
      }
    },

    async duplicateResume(id) {
      if (!(await flush())) return;
      try {
        const src = await library.load(id);
        if (!src) {
          toast.error("Resume not found — it may have been deleted in another tab.");
          return;
        }
        const copy: ResumeDocument = {
          ...structuredClone(src),
          id: newResumeId("copy"),
          draftTitle: `${(src.draftTitle?.trim() || src.name || "Untitled resume").slice(0, 113)} (copy)`,
        };
        await create(copy);
      } catch (err) {
        toast.error(quotaMessage(err));
      }
    },

    async deleteResume(id) {
      if (!(await flush())) return;
      try {
        await library.delete(id, get().resumes.find((r) => r.id === id)?.updatedAt);
        const resumes = await library.list();
        // If the open document was deleted, reset to blank so the next
        // autosave cannot resurrect it.
        if (get().history.present.id === id) {
          resetTyping();
          set({ history: createHistory(blankResume()), resumes, screen: "gallery", dirty: false });
        } else {
          set({ resumes });
        }
      } catch (err) {
        await get().refreshLibrary();
        toast.error(`Could not delete resume (${err instanceof Error ? err.message : "unknown error"}).`);
      }
    },

    async saveNow() {
      const ok = await flush();
      if (get().sessionOnly) {
        toast.warning("Session only. Export a JSON backup to keep your work.");
        return false;
      }
      return ok;
    },

    async importJsonFile(file) {
      try {
        if (file.size > MAX_IMPORT_BYTES) {
          toast.error(`File is too large (${(file.size / 1_000_000).toFixed(1)}MB). Limit is 10MB.`);
          return false;
        }
        const text = await file.text();
        if (text.length > MAX_IMPORT_BYTES) {
          toast.error("File is too large. Limit is 10MB.");
          return false;
        }
        const doc = parseImportedResume(JSON.parse(text));
        // A backup is a new document. Never let its embedded ID overwrite local work.
        doc.id = newResumeId("import");
        return await create(doc);
      } catch (err) {
        toast.error(
          err instanceof SyntaxError
            ? "That file is not valid JSON."
            : `Could not import resume (${err instanceof Error ? err.message : "unknown error"}).`,
        );
        return false;
      }
    },

    exportJson() {
      const doc = get().history.present;
      const json = JSON.stringify({ ...doc, backupFormat: "resume-forge-draft-v1" });
      const file = new Blob([json], { type: "application/json" });
      if (file.size > MAX_IMPORT_BYTES || doc.skills.length > DRAFT_LIST_LIMIT ||
          doc.jobs.some(job => job.sections.some(section => section.bullets.length > DRAFT_LIST_LIMIT))) {
        toast.warning("Full JSON downloaded for recovery. This file exceeds import limits. Reduce it to 10 MB, 1,000 skills and 1,000 bullets per role focus before importing.", { duration: 12000 });
      }
      downloadBlob(file, sanitizeFilename(doc.name));
    },
  };
});

export const selectDoc = (s: AppState) => s.history.present;
