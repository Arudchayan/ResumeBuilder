import { describe, expect, it } from "vitest";
import {
  applyCommand, blankResume, createHistory, dispatch, ensureSectionOrder,
  redo, sampleResume, SECTION_CONFIG, undo,
} from "../index.js";

describe("immutable resume edits", () => {
  it("copies just the contact branch on typing and restores prior values on undo", () => {
    const doc = sampleResume();
    const before = structuredClone(doc.contact);
    const h = dispatch(createHistory(doc), { type: "setField", path: "contact.email", value: "ada@" });
    expect(h.present.contact.email).toBe("ada@");
    expect(h.present.contact).not.toBe(doc.contact);
    expect(h.present.jobs).toBe(doc.jobs);
    expect(h.present.photo).toBe(doc.photo);
    expect(undo(h).present.contact).toEqual(before);
    expect(redo(undo(h)).present.contact.email).toBe("ada@");
  });

  it("isolates new and modified rows from callers while sharing untouched jobs", () => {
    const doc = sampleResume();
    const item = structuredClone(doc.jobs[0]!);
    item.role = "Writer";
    const added = applyCommand(doc, { type: "addArrayItem", key: "jobs", item });
    expect(added.jobs.at(-1)?.role).toBe("Writer");
    expect(added.jobs).not.toBe(doc.jobs);
    expect(added.jobs[0]).toBe(doc.jobs[0]);
    item.role = "Editor";
    const updated = applyCommand(added, { type: "updateArrayItem", key: "jobs", index: 0, item });
    item.role = "Publisher";
    expect(updated.jobs[0]?.role).toBe("Editor");
    expect(added.jobs.at(-1)?.role).toBe("Writer");
    const removed = applyCommand(updated, { type: "removeArrayItem", key: "jobs", index: 0 });
    expect(removed.jobs).toHaveLength(doc.jobs.length);
    expect(updated.jobs).toHaveLength(doc.jobs.length + 1);
    expect(removed.jobs.at(-1)).toBe(added.jobs.at(-1));
    expect(removed.photo).toBe(doc.photo);
  });

  it("does not mutate visibility, photo or document history", () => {
    const doc = blankResume();
    const hidden = applyCommand(doc, { type: "setField", path: "sectionVisibility.skills", value: false });
    const photo = applyCommand(hidden, { type: "setPhoto", dataUrl: "data:image/png;base64,AQ==" });
    expect(doc.sectionVisibility.skills).toBe(true);
    expect(hidden.photo.enabled).toBe(false);
    expect(photo.photo.enabled).toBe(true);
    const incoming = blankResume({ name: "Ada" });
    const replaced = applyCommand(doc, { type: "setDocument", document: incoming });
    expect(replaced.id).toBe(doc.id);
    expect(replaced.contact).toBe(doc.contact);
    expect(replaced.name).toBe("Ada");
    expect(doc.name).toBe("");
  });

  it("skips invalid edits and no-ops without adding history", () => {
    const doc = blankResume();
    for (const path of ["id", "updatedAt", "jobs.0", "contact.email.extra", "__proto__.x",
      "constructor.prototype.x", "sectionVisibility.__proto__", "photo.enabled", "name"]) {
      expect(applyCommand(doc, { type: "setField", path, value: "" })).toBe(doc);
    }
    expect(applyCommand(doc, { type: "addArrayItem", key: "jobs", item: null })).toBe(doc);
    expect(applyCommand(doc, { type: "removeArrayItem", key: "jobs", index: -1 })).toBe(doc);
  });
});

it("keeps every known section editable once, in the user's preferred order", () => {
  const original = ["skills", "unknown", "contact", "skills"];
  const order = ensureSectionOrder(blankResume({ sectionOrder: original }));
  expect(order.slice(0, 2)).toEqual(["skills", "contact"]);
  expect(order).toHaveLength(SECTION_CONFIG.length);
  expect(new Set(order)).toEqual(new Set(SECTION_CONFIG.map(({ id }) => id)));
  expect(original).toEqual(["skills", "unknown", "contact", "skills"]);
});

it("edits a bounded library title without changing the name on the resume", () => {
  const doc = blankResume({ name: "Ada" });
  const title = "a".repeat(120);
  const titled = applyCommand(doc, { type: "setField", path: "draftTitle", value: title });
  expect(titled.draftTitle).toBe(title);
  expect(titled.name).toBe(doc.name);
  expect(applyCommand(doc, { type: "setDocument", document: titled }).draftTitle).toBe(title);
  expect(applyCommand(titled, { type: "setField", path: "draftTitle", value: title + "x" })).toBe(titled);
  expect(applyCommand(titled, { type: "setField", path: "draftTitle", value: "" }).draftTitle).toBe("");
});

it("allows a field command to clear but never inject an uploaded portrait", () => {
  const photo = { enabled: true, dataUrl: "data:image/png;base64,AQ==", url: "" };
  const doc = blankResume({ photo });
  const path = "photo.dataUrl";
  expect(applyCommand(doc, { type: "setField", path, value: "https://example.org" })).toBe(doc);
  const next = applyCommand(doc, { type: "setField", path, value: "" });
  expect(next.photo).toEqual({ ...photo, dataUrl: "" });
  expect(doc.photo.dataUrl).toBe("data:image/png;base64,AQ==");
});
