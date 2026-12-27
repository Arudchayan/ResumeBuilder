import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { blankResume, parseResumeData } from "@resume/core";
import { IndexedDbStorage, migrateLegacyDraft } from "../index.js";

describe("IndexedDbStorage", () => {
  it("persists documents", async () => {
    const storage = new IndexedDbStorage();
    const doc = blankResume({ name: "IDB" });
    await storage.save(doc);
    const loaded = await storage.load(doc.id);
    expect(loaded?.name).toBe("IDB");
    const list = await storage.list();
    expect(list.some((m) => m.id === doc.id)).toBe(true);
  });

  it("creates a resume with a given template", async () => {
    const storage = new IndexedDbStorage();
    const created = await storage.create("ats");
    expect(created.template).toBe("ats");
    const list = await storage.list();
    expect(list.some((m) => m.id === created.id)).toBe(true);
  });

  it("round-trips through parsed JSON", () => {
    const doc = blankResume({ name: "Round" });
    const back = parseResumeData(JSON.parse(JSON.stringify(doc)));
    expect(back.name).toBe("Round");
  });
});

it("reopens unfinished fields and long pasted text without truncation", async () => {
  const storage = new IndexedDbStorage();
  const doc = blankResume({
    contact: { email: "a@", phone: "+", location: "" },
    summary: "A".repeat(2100),
    links: [{ label: "Portfolio", url: "https://" }],
  });
  await storage.save(doc);
  expect(await storage.load(doc.id)).toEqual({ ...doc, updatedAt: expect.any(Number) });
});

it("preserves a valid legacy draft for retry when IndexedDB fails", async () => {
  const entries = new Map([["resume_draft", JSON.stringify({ name: "Ada" })]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key),
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  });
  try {
    vi.spyOn(IndexedDbStorage.prototype, "save").mockRejectedValueOnce(new Error("quota"));
    await expect(migrateLegacyDraft()).rejects.toThrow("quota");
    expect([...entries.keys()]).toEqual(["resume_draft"]);
    expect((await migrateLegacyDraft())?.name).toBe("Ada");
    expect(entries.has("resume_draft")).toBe(false);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it("protects newer edits and deletions from stale tabs", async () => {
  const first = new IndexedDbStorage();
  const second = new IndexedDbStorage();
  const doc = await first.create();
  const old = (await second.load(doc.id))!;
  await first.save({ ...doc, name: "Newer" });
  await expect(second.save({ ...old, name: "Older" })).rejects.toThrow("Another tab");
  await expect(second.delete(doc.id, old.updatedAt)).rejects.toThrow("Another tab");
  expect((await second.load(doc.id))?.name).toBe("Newer");
  await first.delete(doc.id);
  await expect(second.save(old)).rejects.toThrow("Another tab");
  expect(await first.load(doc.id)).toBeNull();
});

it("migrates unfinished, unversioned drafts without silently dropping skills", async () => {
  const skills = Array.from({ length: 101 }, (_, i) => `Skill ${i}`);
  const raw = JSON.stringify({ skills, contact: { email: "ada@" } });
  const entries = new Map([["resume_draft", raw]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key),
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  });
  try {
    const migrated = await migrateLegacyDraft();
    expect(migrated?.skills).toEqual(skills);
    const loaded = await new IndexedDbStorage().load(migrated!.id);
    expect(loaded?.contact.email).toEqual("ada@");
    expect(loaded?.skills).toEqual(skills);
    expect(entries.has("resume_draft")).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("leaves oversized legacy data intact if recovery storage is full", async () => {
  const raw = JSON.stringify({ skills: Array(1001).fill("skill") });
  const entries = new Map([["resume_draft", raw]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key),
    setItem: () => { throw new Error("quota"); },
    removeItem: (key: string) => entries.delete(key),
  });
  try {
    await expect(migrateLegacyDraft()).rejects.toThrow("quota");
    expect(entries.get("resume_draft")).toBe(raw);
    expect(entries.size).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
