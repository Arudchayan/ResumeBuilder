import type { IrBlock, LayoutIr } from "../ir/documentToIr.js";
import { themeCssVars } from "@resume/ui";
import { PageBreakGuides } from "./PageBreakGuides.js";
import { PAPER_PRESETS, type PaperId } from "./paper.js";
import "./ResumePreview.css";

function BlockView({ block }: { block: IrBlock }) {
  switch (block.type) {
    case "heading":
      return block.level === 1 ? <h1>{block.text}</h1> : <h2>{block.text}</h2>;
    case "accentBar":
      return <hr />;
    case "paragraph":
      return <p className={block.muted ? "rb-headline" : block.compact ? "rb-dense" : ""}>{block.text}</p>;
    case "kv":
      return <div className="rb-keep rb-field"><small>{block.label}</small>{block.value}</div>;
    case "link":
      return <a href={block.href} target="_blank" rel="noreferrer noopener">{block.label}</a>;
    case "photo":
      return <img src={block.src} referrerPolicy="no-referrer" alt="" />;
    case "lineItem":
      return <p className="rb-keep"><strong>{block.text}</strong> {block.muted}</p>;
    case "entry":
      return (
        <article className="rb-entry">
          <header>
            <strong>{block.title}</strong>
            {block.meta && <span>{block.meta}</span>}
          </header>
          {block.subtitle && <div className="rb-company">{block.subtitle}</div>}
          {block.url && <a href={block.url} target="_blank" rel="noreferrer noopener">{block.url}</a>}
          {block.subsections?.map((sec, i) => (
            <div key={i}>
              {sec.title && <h3>{sec.title}</h3>}
              {sec.bullets.length > 0 && (
                <ul>{sec.bullets.map((line, j) => <li className="rb-keep" key={j}>{line}</li>)}</ul>
              )}
            </div>
          ))}
          {block.body?.map((line, i) => <p key={i}>{line}</p>)}
        </article>
      );
  }
}

/** Classic two-column sheet rendered straight from the IR (same blocks DOCX consumes). */
export function ResumePreview({
  ir,
  zoom = 1,
  contentPadding = 48,
  fontScale = 100,
  onSectionClick,
  className = "",
  pageCount = 1,
  showPageGuides = true,
  paperId = "a4",
}: {
  ir: LayoutIr;
  zoom?: number;
  contentPadding?: number;
  fontScale?: number;
  onSectionClick?: (sectionId: string) => void;
  className?: string;
  pageCount?: number;
  showPageGuides?: boolean;
  paperId?: PaperId;
}) {
  const paper = PAPER_PRESETS[paperId] ?? PAPER_PRESETS.a4;

  const vars = themeCssVars(ir.themeId);
  const isSidebar = ir.templateId === "sidebar";
  const pad = contentPadding;

  const renderColumn = (blocks: IrBlock[], key: string) =>
    blocks.map((block, idx) => (
      <div
        key={`${key}-${idx}-${block.type}`}
        data-section={block.sectionId}
        className={onSectionClick && block.type !== "link" ? "rb-editable" : undefined}
        onClick={onSectionClick && block.sectionId ? (event) => {
          if (!(event.target as Element).closest("a,button")) onSectionClick(block.sectionId!);
        } : undefined}
      >
        {onSectionClick && block.sectionId && blocks[idx - 1]?.sectionId !== block.sectionId && (
          <button type="button" className="rb-jump" onClick={() => onSectionClick(block.sectionId!)}>
            Edit {block.sectionId}
          </button>
        )}
        <BlockView block={block} />
      </div>
    ));

  return (
    <div
      className={`origin-top-left ${className}`}
      style={{
        ...vars,
        transform: `scale(${zoom})`,
        width: `calc(${paper.widthMm}mm * ${zoom})`,
      }}
      data-template={ir.templateId}
    >
      <div
        className={`sheet relative bg-white text-slate-900 shadow-lg ${
          isSidebar ? "border" : "flex flex-col"
        }`}
        data-page-count={pageCount}
        data-paper={paper.id}
        style={{
          width: `${paper.widthMm}mm`,
          minHeight: `${paper.heightMm}mm`,
          fontSize: `${(ir.templateId === "compact" ? 12.5 : 14) * fontScale / 100}px`,
          ...(isSidebar ? {} : { padding: `${pad}px` }),
        }}
      >
        <PageBreakGuides
          pages={pageCount}
          pageHeightMm={paper.heightMm}
          pageWidthMm={paper.widthMm}
          visible={showPageGuides}
        />
        {isSidebar ? (
          <div
            className="sheet-grid relative z-[1] grid"
            style={{ gridTemplateColumns: "30% minmax(0, 1fr)", minHeight: `${paper.heightMm}mm` }}
          >
            <aside
              className="border-r"
              style={{
                padding: `${pad}px ${pad * 0.667}px`,
                background:
                  "linear-gradient(180deg, var(--theme-gradient-from) 0%, var(--theme-gradient-to) 100%)",
              }}
            >
              {renderColumn(ir.columns.find((c) => c.id === "aside")?.blocks ?? [], "aside")}
            </aside>
            <main style={{ padding: `${pad}px` }}>
              {renderColumn(ir.columns.find((c) => c.id === "main")?.blocks ?? [], "main")}
            </main>
          </div>
        ) : (
          <div className="relative z-[1]">
            {renderColumn(ir.columns[0]?.blocks ?? [], "main")}
          </div>
        )}
      </div>
    </div>
  );
}

export function TemplateThumb({
  accent,
}: {
  accent: string;
}) {
  return (
    <div
      className="aspect-[210/297] w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
      style={{ borderTopColor: accent, borderTopWidth: 4 }}
    >
      <div className="flex h-full">
        <div className="w-[30%] border-r p-2" style={{ background: `linear-gradient(180deg, ${accent}22, #fff)` }}>
          <div className="mb-2 h-1.5 w-10 rounded bg-slate-300" />
          <div className="mb-1 h-1 w-full rounded bg-slate-200" />
          <div className="mb-1 h-1 w-4/5 rounded bg-slate-200" />
          <div className="mt-3 flex flex-wrap gap-1">
            <span className="h-2 w-8 rounded-full border bg-slate-50" />
            <span className="h-2 w-6 rounded-full border bg-slate-50" />
          </div>
        </div>
        <div className="flex-1 space-y-2 p-3">
          <div className="h-3 w-2/3 rounded" style={{ background: accent }} />
          <div className="h-1 w-12 rounded-full" style={{ background: accent }} />
          <div className="h-1.5 w-full rounded bg-slate-200" />
          <div className="h-1.5 w-5/6 rounded bg-slate-200" />
        </div>
      </div>
    </div>
  );
}
