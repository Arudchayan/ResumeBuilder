import { describe, expect, it } from "vitest";
import { blankResume, sampleResume } from "@resume/core";
import { documentToIr, TEMPLATES } from "../index.js";

describe("documentToIr", () => {
  it("builds sidebar IR with classic Details heading", () => {
    const ir = documentToIr(sampleResume());
    expect(ir.templateId).toBe("sidebar");
    expect(ir.columns).toHaveLength(2);
    const aside = ir.columns.find((c) => c.id === "aside");
    expect(aside?.blocks.some((b) => b.type === "heading" && b.text === "Details")).toBe(true);
    const main = ir.columns.find((c) => c.id === "main");
    expect(main?.blocks.some((b) => b.type === "accentBar")).toBe(true);
    expect(main?.blocks.some((b) => b.type === "heading" && b.text === "Employment History")).toBe(true);
  });

  it("builds ats as single column", () => {
    const ir = documentToIr(blankResume({ template: "ats", name: "Ada", skills: ["TS"] }));
    expect(ir.columns).toHaveLength(1);
    expect(ir.columns[0]?.blocks.some((b) => b.type === "heading")).toBe(true);
  });

  it("exposes three templates", () => {
    expect(TEMPLATES.map((t) => t.id).sort()).toEqual(["ats", "compact", "sidebar"]);
  });
});

describe("resume content fidelity", () => {
  it.each(["sidebar", "ats", "compact"] as const)("omits empty rows in %s", (template) => {
    const doc = blankResume({ template, edus: [{ degree: "", school: "", when: "" }] });
    expect(documentToIr(doc).columns.flatMap((c) => c.blocks)).toEqual([]);
  });

  it("preserves skills order and links even with partial, duplicate legacy sections", () => {
    const doc = blankResume({
      template: "ats", name: "Ada", skills: ["JS", "SQL"],
      links: [{ label: "", url: "example.com" }],
      sectionOrder: ["skills", "skills", "identity"],
    });
    const blocks = documentToIr(doc, { skillsDensity: "compact" }).columns[0]!.blocks;
    expect(blocks[0]).toMatchObject({ type: "heading", text: "Skills" });
    expect(blocks[1]).toMatchObject({ text: "JS, SQL", compact: true });
    expect(blocks[2]).toMatchObject({ text: "Ada" });
    expect(blocks.at(-1)).toMatchObject({ href: "https://example.com/", label: "example.com" });
  });

  it("does not load a portrait from a remote or legacy URL without opt-in", () => {
    const doc = blankResume({ photo: { enabled: true, dataUrl: "https://example.com/p.jpg", url: "" } });
    expect(documentToIr(doc).columns[0]?.blocks).toEqual([]);
    const approved = "https://approved.example/portrait.png";
    const options = { allowRemotePhoto: approved };
    expect(documentToIr(doc, options).columns[0]?.blocks).toEqual([]);
    doc.photo.url = approved;
    expect(documentToIr(doc, options).columns[0]?.blocks[0]).toMatchObject({ type: "photo", src: approved });
    doc.photo.url = "https://other.example/photo.jpg";
    expect(documentToIr(doc, options).columns[0]?.blocks).toEqual([]);
  });

  it("never creates active links for unsupported schemes while typing", () => {
    const doc = blankResume({ links: [{ label: "Portfolio", url: "file:///tmp/example" }] });
    expect(documentToIr(doc).columns[0]?.blocks.some((b) => b.type === "link")).toBe(false);
  });
});
