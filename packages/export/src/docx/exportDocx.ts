import {
  Document,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  ExternalHyperlink,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  TableBorders,
  TableLayoutType,
  ShadingType,
} from "docx";
import type { ResumeDocument } from "@resume/core";
import { documentToIr, themes, PAPER_PRESETS, type IrBlock } from "@resume/templates";

import type { DocxOptions } from "../index.js";

type Style = { scale: number; color: string; fill: string; width: number };

function blocksToParagraphs(blocks: IrBlock[], style: Style): Paragraph[] {
  const size = (halfPoints: number) => Math.round(halfPoints * style.scale);
  const out: Paragraph[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case "heading":
        out.push(
          new Paragraph({
            children: [new TextRun({
              text: block.text,
              bold: true,
              size: size(block.level === 1 ? 46 : 21),
              color: block.level === 1 ? "1C283A" : style.color,
            })],
            keepNext: true,
            heading: block.level === 1 ? HeadingLevel.TITLE : HeadingLevel.HEADING_2,
            spacing: { before: block.level === 1 ? 0 : 200, after: 80 },
          }),
        );
        break;
      case "accentBar":
        break;
      case "paragraph":
        out.push(
          new Paragraph({
            children: [
              new TextRun({
                text: block.text,
                bold: Boolean(block.muted),
                size: size(block.muted ? 22 : block.compact ? 18 : 20),
              }),
            ],
            spacing: { after: 60 },
          }),
        );
        break;
      case "kv":
        out.push(
          new Paragraph({
            children: [
              new TextRun({ text: `${block.label}: `, bold: true, size: size(18) }),
              new TextRun({ text: block.value, size: size(18) }),
            ],
          }),
        );
        break;
      case "link":
        out.push(
          new Paragraph({
            children: [
              new ExternalHyperlink({
                children: [new TextRun({ text: block.label, style: "Hyperlink", size: size(18) })],
                link: block.href,
              }),
            ],
          }),
        );
        break;
      case "photo": {
        // Only embed supported local files. Never fetch an external portrait.
        const match = /^data:image\/(png|jpeg|gif|bmp);base64,/i.exec(block.src);
        if (!match) break;
        const mime = match[1]!.toLowerCase();
        const type = mime === "jpeg" ? "jpg" : mime as "gif" | "png" | "bmp";
        out.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new ImageRun({
            type,
            data: block.src,
            transformation: { width: 100, height: 100 },
          })],
        }));
        break;
      }
      case "lineItem":
        out.push(
          new Paragraph({
            children: [
              new TextRun({ text: block.text, bold: true, size: size(19) }),
              block.muted
                ? new TextRun({ text: ` ${block.muted}`, size: size(18), color: "64748B" })
                : new TextRun({ text: "" }),
            ],
          }),
        );
        break;
      case "entry": {
        out.push(
          new Paragraph({
            children: [
              new TextRun({ text: block.title, bold: true, size: size(22) }),
              block.meta
                ? new TextRun({ text: `  ${block.meta}`, size: size(18), color: "64748B" })
                : new TextRun({ text: "" }),
            ],
            spacing: { before: 120 },
          }),
        );
        if (block.subtitle) {
          out.push(
            new Paragraph({
              children: [new TextRun({ text: block.subtitle, bold: true, size: size(18), color: "64748B" })],
            }),
          );
        }
        if (block.url) {
          out.push(
            new Paragraph({
              children: [
                new ExternalHyperlink({
                  children: [new TextRun({ text: block.url, style: "Hyperlink", size: size(16) })],
                  link: block.url,
                }),
              ],
            }),
          );
        }
        for (const sec of block.subsections ?? []) {
          if (sec.title) {
            out.push(
              new Paragraph({
                children: [new TextRun({ text: sec.title, bold: true, size: size(19) })],
              }),
            );
          }
          for (const line of sec.bullets) {
            out.push(new Paragraph({ children: [new TextRun({ text: line, size: size(20) })], bullet: { level: 0 } }));
          }
        }
        for (const line of block.body ?? []) {
          out.push(new Paragraph({ children: [new TextRun({ text: line, size: size(19) })] }));
        }
        break;
      }
      default: {
        const _exhaustive: never = block;
        void _exhaustive;
        break;
      }
    }
  }
  return out;
}

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "auto" } as const;
const NO_CELL_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
} as const;

function paragraphsOrEmpty(blocks: IrBlock[], style: Style): Paragraph[] {
  const paragraphs = blocksToParagraphs(blocks, style);
  return paragraphs.length > 0 ? paragraphs : [new Paragraph({ text: "" })];
}

function buildSidebarTable(asideBlocks: IrBlock[], mainBlocks: IrBlock[], style: Style): Table {
  const asideWidth = Math.round(style.width * 0.30);
  const mainWidth = style.width - asideWidth;
  return new Table({
    width: { size: style.width, type: WidthType.DXA },
    columnWidths: [asideWidth, mainWidth],
    layout: TableLayoutType.FIXED,
    borders: TableBorders.NONE,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: asideWidth, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            shading: { fill: style.fill, type: ShadingType.CLEAR },
            children: paragraphsOrEmpty(asideBlocks, style),
          }),
          new TableCell({
            width: { size: mainWidth, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: paragraphsOrEmpty(mainBlocks, style),
          }),
        ],
      }),
    ],
  });
}

export async function exportDocxBlob(doc: ResumeDocument, options: DocxOptions = {}): Promise<Blob> {
  const ir = documentToIr(doc, options);
  const paper = PAPER_PRESETS[options.paperId ?? "a4"];
  // Word uses twips (1/1440 inch), CSS uses 96 px per inch.
  const width = Math.round(paper.widthMm * 1440 / 25.4);
  const height = Math.round(paper.heightMm * 1440 / 25.4);
  const margin = Math.round((options.contentPadding ?? 48) * 15);
  const theme = themes[doc.theme] ?? themes.teal;
  const style = {
    width: width - 2 * margin,
    color: theme.dark.slice(1),
    fill: theme.surface.slice(1),
    scale: ((options.fontScale ?? 100) / 100) * (doc.template === "compact" ? 0.92 : 1),
  };
  let children: (Paragraph | Table)[];

  if (ir.templateId === "sidebar") {
    const aside = ir.columns.find((c) => c.id === "aside");
    const main = ir.columns.find((c) => c.id === "main");
    children = [buildSidebarTable(aside?.blocks ?? [], main?.blocks ?? [], style)];
  } else {
    const main = ir.columns[0]!;
    children = blocksToParagraphs(main.blocks, style);
  }

  const document = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width, height },
            margin: { top: margin, right: margin, bottom: margin, left: margin },
          },
        },
        children:
          children.length > 0
            ? children
            : [
                new Paragraph({
                  children: [new TextRun("Empty resume")],
                  alignment: AlignmentType.CENTER,
                }),
              ],
      },
    ],
  });

  return Packer.toBlob(document);
}
