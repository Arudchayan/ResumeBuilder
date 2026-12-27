import { describe, expect, it } from "vitest";
import {
  applyCommand,
  blankResume,
  createHistory,
  dispatch,
  undo,
  redo,
  parseResumeData,
  parseImportedResume,
} from "../index.js";

describe("resumeSchema", () => {
  it("accepts blank resume", () => {
    expect(() => parseResumeData(blankResume())).not.toThrow();
  });

  it("rejects invalid email", () => {
    expect(() =>
      parseResumeData(blankResume({ contact: { email: "nope", phone: "", location: "" } })),
    ).toThrow();
  });

  it("imports legacy modern template and array tech", () => {
    const doc = parseResumeData({
      name: "Ada",
      template: "modern",
      contact: { email: "a@b.com", phone: "", location: "" },
      projects: [
        {
          title: "Tool",
          description: "Desc",
          tech: ["Python", "Spark"],
          when: "Mar 2024 — Aug 2024",
        },
      ],
    });
    expect(doc.template).toBe("sidebar");
    expect(doc.projects[0]?.tech).toBe("Python, Spark");
    expect(doc.projects[0]?.start).toBe("Mar 2024");
    expect(doc.projects[0]?.end).toBe("Aug 2024");
  });
});

describe("commands + history", () => {
  it("applies setField", () => {
    const doc = applyCommand(blankResume(), { type: "setField", path: "name", value: "Ada" });
    expect(doc.name).toBe("Ada");
  });

  it("supports undo/redo", () => {
    let h = createHistory(blankResume());
    h = dispatch(h, { type: "setField", path: "name", value: "Ada" });
    expect(h.present.name).toBe("Ada");
    h = undo(h);
    expect(h.present.name).toBe("");
    h = redo(h);
    expect(h.present.name).toBe("Ada");
  });

  it("reorders sections", () => {
    const doc = applyCommand(blankResume(), {
      type: "setField",
      path: "sectionOrder",
      value: ["skills", "identity", "contact"],
    });
    expect(doc.sectionOrder?.[0]).toBe("skills");
  });
});

it("requires opt-in for remote images on import", () => {
  const photo = { enabled: true, url: "https://example.org/image.png" };
  expect(parseImportedResume({ name: "Ada", photo }).photo).toMatchObject({ ...photo, enabled: false });
});

it("restores unfinished contact fields in a draft backup while retaining structural checks", () => {
  const data = { backupFormat: "resume-forge-draft-v1", contact: { email: "a@" } };
  expect(parseImportedResume(data).contact.email).toBe("a@");
  expect(() => parseImportedResume({ ...data, contact: 1 })).toThrow();
});

it("unknown visibility overrides cannot prevent edited drafts from reopening", () => {
  const sectionVisibility = Object.fromEntries(Array.from({ length: 64 }, (_, i) => ["old" + i, false]));
  const doc = parseImportedResume({ name: "Ada", sectionVisibility });
  const edited = applyCommand(doc, { type: "setField", path: "sectionVisibility.identity", value: false });
  expect(parseImportedResume(edited).sectionVisibility).toEqual({ identity: false });
});
