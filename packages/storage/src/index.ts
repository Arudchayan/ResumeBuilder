import {
  blankResume,
  parseResumeDraft,
  parseImportedResume,
  parseResumeMeta,
  normalizeTemplateId,
  type ResumeDocument,
} from "@resume/core";

const DB_NAME = "resume-builder-v2";
const STORE = "resumes";
const DB_VERSION = 1;
const LEGACY_KEY = "resume_draft";
const MIGRATED_FLAG = "resume_draft_migrated_v2";
const QUARANTINE_KEY = "resume_draft_quarantine_v2";

function newId(prefix: string): string {
  try {
    const uuid = globalThis.crypto?.randomUUID?.();
    if (uuid) return uuid;
  } catch {
    // fall through to the Math.random fallback below
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err instanceof Error ? err : new Error("IndexedDB unavailable"));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    let blocked = false;
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) return db.close();
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    req.onblocked = () => {
      blocked = true;
      reject(new Error("IndexedDB upgrade blocked by another tab"));
    };
  });
}

/** Migrate localStorage resume_draft → IndexedDB once. */
export async function migrateLegacyDraft(): Promise<ResumeDocument | null> {
  if (typeof localStorage === "undefined") return null;
  if (localStorage.getItem(MIGRATED_FLAG) === "1") return null;
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) {
    localStorage.setItem(MIGRATED_FLAG, "1");
    return null;
  }
  let doc: ResumeDocument;
  try {
    doc = parseImportedResume(JSON.parse(raw));
  } catch {
    // Remove the original only after a complete recovery copy exists.
    localStorage.setItem(QUARANTINE_KEY, raw);
    localStorage.removeItem(LEGACY_KEY);
    localStorage.setItem(MIGRATED_FLAG, "1");
    return null;
  }
  // Storage failure is retryable. Never quarantine a valid draft on quota errors.
  doc.id = newId("legacy");
  await new IndexedDbStorage().save(doc);
  localStorage.removeItem(LEGACY_KEY);
  localStorage.setItem(MIGRATED_FLAG, "1");
  return doc;
}

export type ResumeMeta = {
  id: string;
  title: string;
  template: string;
  updatedAt: number;
};

export class DraftConflict extends Error {
  constructor() {
    super("Another tab changed this draft. Refresh the library to see the latest version.");
  }
}

export class IndexedDbStorage {
  // Revisions are separate from undoable document timestamps.
  private revisions = new Map<string, number>();

  async load(id: string): Promise<ResumeDocument | null> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      db.close(); // Pending transactions finish before the connection closes.
      tx.onabort = () => reject(tx.error ?? new Error("Load aborted"));
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => {
        const value = req.result;
        try {
          const doc = value ? parseResumeDraft(value) : null;
          if (doc) this.revisions.set(id, doc.updatedAt);
          resolve(doc);
        } catch (err) {
          reject(err);
        }
      };
      req.onerror = () => reject(req.error);
    });
  }

  async save(doc: ResumeDocument): Promise<void> {
    const db = await openDb();
    const expected = this.revisions.get(doc.id);
    const updatedAt = Math.max(Date.now(), (expected ?? 0) + 1);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      db.close();
      const store = tx.objectStore(STORE);
      // Check and write in one transaction so two tabs cannot race each other.
      const read = store.get(doc.id);
      read.onsuccess = () => {
        const current = read.result;
        if (current ? (current.updatedAt ?? 0) !== expected : expected !== undefined) {
          reject(new DraftConflict());
          tx.abort();
          return;
        }
        store.put({ ...doc, updatedAt });
      };
      tx.onabort = () => reject(tx.error ?? new Error("Save aborted"));
      tx.oncomplete = () => {
        this.revisions.set(doc.id, updatedAt);
        resolve();
      };
    });
  }

  async delete(id: string, expected?: number): Promise<void> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      db.close();
      const store = tx.objectStore(STORE);
      const read = store.get(id);
      read.onsuccess = () => {
        if (read.result && expected !== undefined && (read.result.updatedAt ?? 0) !== expected) {
          reject(new DraftConflict());
          tx.abort();
          return;
        }
        store.delete(id);
      };
      tx.onabort = () => reject(tx.error ?? new Error("Deletion aborted"));
      tx.oncomplete = () => {
        this.revisions.delete(id);
        resolve();
      };
    });
  }

  async list(): Promise<ResumeMeta[]> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      db.close();
      tx.onabort = () => reject(tx.error ?? new Error("Listing aborted"));
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as unknown[]) ?? [];
        // Loose meta parse: a row with a strict body field still shows up;
        // full validation happens on load().
        const metas: ResumeMeta[] = [];
        for (const row of rows) {
          const meta = parseResumeMeta(row);
          if (!meta) continue;
          metas.push({
            id: meta.id,
            title: meta.draftTitle.trim() || meta.name || "Untitled resume",
            template: meta.template,
            updatedAt: meta.updatedAt,
          });
        }
        resolve(metas.sort((a, b) => b.updatedAt - a.updatedAt));
      };
      req.onerror = () => reject(req.error);
    });
  }

  async create(template = "sidebar"): Promise<ResumeDocument> {
    const doc = blankResume({ template: normalizeTemplateId(template) });
    await this.save(doc);
    return doc;
  }
}

export { newId as newResumeId };
