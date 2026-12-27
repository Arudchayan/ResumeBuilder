import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { blankResume } from "@resume/core";
import { exportDocxBlob } from "./exportDocx.js";

describe("Word export", () => {
  it("writes the selected paper, margins, type scale, content and normalized links", async () => {
    const doc = blankResume({
      template: "ats", name: "Ada", skills: ["TypeScript", "SQL"], theme: "blue",
      links: [{ label: "", url: "example.com" }], summary: "A & B",
      awards: [{ title: "Hidden award", issuer: "", when: "" }], sectionVisibility: { awards: false },
    });
    const blob = await exportDocxBlob(doc, { paperId: "letter", contentPadding: 32, fontScale: 90 });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain('w:w="12240"');
    expect(xml).toContain('w:h="15840"');
    expect(xml).toContain('w:top="480"');
    expect(xml).toContain('w:val="41"');
    expect(xml).toContain("1e40af");
    expect(xml).toContain("A &amp; B");
    expect(xml).toContain("Skills");
    expect(xml).not.toContain("Hidden award");
    expect(xml).not.toContain("<w:tbl>");
    expect(await zip.file("word/_rels/document.xml.rels")!.async("string")).toContain("https://example.com/");
  });

  it("embeds an inline PNG in the sidebar", async () => {
    const dataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
    const doc = blankResume({ name: "Ada", photo: { enabled: true, dataUrl, url: "" } });
    const blob = await exportDocxBlob(doc);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(zip.file(/^word\/media\/.+\.png$/)).toHaveLength(1);
    expect(await zip.file("word/document.xml")!.async("string")).toContain("<w:tbl>");
  });
});
