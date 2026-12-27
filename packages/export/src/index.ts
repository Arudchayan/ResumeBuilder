import type { ResumeDocument } from "@resume/core";
import type { LayoutOptions, PaperId } from "@resume/templates";

export interface DocxOptions extends LayoutOptions {
  paperId?: PaperId;
  contentPadding?: number;
  fontScale?: number;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadDocx(doc: ResumeDocument, filename = "resume.docx", options?: DocxOptions) {
  const { exportDocxBlob } = await import("./docx/exportDocx.js");
  downloadBlob(await exportDocxBlob(doc, options), filename);
}
