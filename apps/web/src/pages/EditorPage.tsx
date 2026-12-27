import { BrandMark } from "../components/Brand";
import { useEffect, useMemo, useRef, useState } from "react";
import { SECTION_CONFIG, ensureSectionOrder } from "@resume/core";
import {
  PAPER_PRESETS,
  applyOnePageVisibility,
  defaultSkillsDensity,
  documentToIr,
  findPageCrossings,
  measureSheetPages,
  ResumePreview,
  suggestFitStep,
  TEMPLATES,
  trimOlderJobs,
  type PageCrossing,
  type PaperId,
  type SheetPageMetrics,
  type SkillsDensity,
} from "@resume/templates";
import { Button, Dialog, themes, themeCssVars } from "@resume/ui";
import {
  Check,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  ChevronUp,
  ChevronDown,
  HelpCircle,
  Maximize2,
  Minimize2,
  Redo2,
  RotateCcw,
  Ruler,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { downloadDocx } from "@resume/export";
import { useAppStore, sanitizeFilename } from "../lib/store";
import { SectionEditor } from "../components/SectionEditor";

function TocItem({
  label,
  required,
  active,
  visible,
  first,
  last,
  onSelect,
  onToggleVisible,
  onMove,
}: {
  label: string;
  required: boolean;
  active: boolean;
  visible: boolean;
  first: boolean;
  last: boolean;
  onSelect: () => void;
  onToggleVisible: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  return (
    <li className={`toc-item ${active ? "is-active" : ""}`}>
      <button
        type="button"
        className="toc-grip"
        aria-label={`Move ${label} up`}
        title={`Move ${label} up`}
        disabled={first}
        onClick={() => onMove(-1)}
      >
        <ChevronUp className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        className="toc-grip"
        aria-label={`Move ${label} down`}
        title={`Move ${label} down`}
        disabled={last}
        onClick={() => onMove(1)}
      >
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        className="toc-select"
        aria-current={active ? "page" : undefined}
      >
        <span className="toc-label">{label}</span>
        {required ? <span className="toc-required">Core</span> : null}
      </button>
      <button
        type="button"
        aria-pressed={visible}
        aria-label={`${visible ? "Hide" : "Show"} ${label}`}
        title={`${visible ? "Hide" : "Show"} ${label}`}
        className="toc-visibility"
        onClick={onToggleVisible}
      >
        {visible ? <Eye className="h-4 w-4" aria-hidden="true" /> : <EyeOff className="h-4 w-4" aria-hidden="true" />}
      </button>
    </li>
  );
}

function shouldDeferUndo(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
}

function formatSavedTime(timestamp: number | null) {
  if (!timestamp) return "Ready to edit";
  return `Saved ${new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
}

export function EditorPage() {
  const doc = useAppStore((s) => s.history.present);
  const apply = useAppStore((s) => s.apply);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const canUndo = useAppStore((s) => s.history.past.length > 0);
  const canRedo = useAppStore((s) => s.history.future.length > 0);
  const activeSection = useAppStore((s) => s.activeSection);
  const setActiveSection = useAppStore((s) => s.setActiveSection);
  const zoom = useAppStore((s) => s.zoom);
  const setZoom = useAppStore((s) => s.setZoom);
  const sessionOnly = useAppStore((s) => s.sessionOnly);
  const dirty = useAppStore((s) => s.dirty);
  const lastSaved = useAppStore((s) => s.lastSaved);
  const setScreen = useAppStore((s) => s.setScreen);
  const setModal = useAppStore((s) => s.setModal);
  const exportJson = useAppStore((s) => s.exportJson);
  const saveNow = useAppStore((s) => s.saveNow);
  const [mobilePane, setMobilePane] = useState<"sections" | "edit" | "preview">("edit");
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
  const [contentPadding, setContentPadding] = useState(48);
  const [fontScale, setFontScale] = useState(100);
  const [previewMode, setPreviewMode] = useState<"fit" | "inspect">("fit");
  const [showPageGuides, setShowPageGuides] = useState(true);
  const [paperId, setPaperId] = useState<PaperId>("a4");
  const [skillsDensity, setSkillsDensity] = useState<SkillsDensity>(() => defaultSkillsDensity(doc));
  const [pageMetrics, setPageMetrics] = useState<SheetPageMetrics>({
    pages: 1,
    heightMm: PAPER_PRESETS.a4.heightMm,
    overflowMm: 0,
  });
  const [crossings, setCrossings] = useState<PageCrossing[]>([]);
  const previewHostRef = useRef<HTMLDivElement>(null);
  const paper = PAPER_PRESETS[paperId];

  const order = ensureSectionOrder(doc);
  const [exportOpen, setExportOpen] = useState(false);
  const [hideExtras, setHideExtras] = useState(false);
  const [limitRoles, setLimitRoles] = useState(false);
  const [approvedPhoto, setApprovedPhoto] = useState("");
  const output = useMemo(() => {
    const roles = limitRoles ? trimOlderJobs(doc, 3) : doc;
    return hideExtras ? { ...roles, sectionVisibility: applyOnePageVisibility(roles) } : roles;
  }, [doc, limitRoles, hideExtras]);
  const allowRemotePhoto = Boolean(approvedPhoto && approvedPhoto === doc.photo.url);
  const ir = useMemo(() => documentToIr(output, { skillsDensity, allowRemotePhoto: approvedPhoto }),
    [output, skillsDensity, approvedPhoto]);
  const review = [
    doc.sectionVisibility?.identity === false ? ["identity", "Identity is hidden"] : !doc.name.trim() && ["identity", "Add your full name"],
    doc.sectionVisibility?.contact === false ? ["contact", "Contact details are hidden"] :
      !doc.contact.email.trim() && !doc.contact.phone.trim() ? ["contact", "Add an email or phone number"] :
      doc.contact.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(doc.contact.email) && ["contact", "Check your email address"],
    !doc.headline.trim() && ["identity", "Add a headline for your target role"],
  ].filter((item): item is string[] => Boolean(item));
  const editSection = (id: string) => {
    setExportOpen(false);
    setActiveSection(id);
    setMobilePane("edit");
    requestAnimationFrame(() => document.getElementById("editor-panel")?.focus());
  };
  const cssVars = themeCssVars(doc.theme);
  const activeMeta = SECTION_CONFIG.find((section) => section.id === activeSection);
  const visibleCount = order.filter((id) => doc.sectionVisibility?.[id] !== false).length;
  const pageSummary =
    pageMetrics.pages === 1
      ? `Estimated 1 × ${paper.name} page`
      : `Estimated ${pageMetrics.pages} × ${paper.name} pages`;

  useEffect(() => {
    setSkillsDensity(defaultSkillsDensity(doc));
  }, [doc.id, doc.skills?.length]);

  const fitPreview = () => {
    const host = previewHostRef.current;
    if (!host) return;
    const sheetPx = (paper.widthMm / 25.4) * 96;
    const available = host.clientWidth - 48;
    if (available > 0) setZoom(Math.min(1, Math.max(0.2, available / sheetPx)));
  };

  useEffect(() => {
    if (previewMode !== "fit") return;
    fitPreview();
    const onResize = () => fitPreview();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [previewMode, paperId, mobilePane]);

  useEffect(() => {
    const host = previewHostRef.current;
    if (!host) return;

    const updateMetrics = () => {
      const sheet = host.querySelector<HTMLElement>(".sheet");
      if (!sheet?.offsetWidth) return;
      host.style.setProperty("--scaled-height", `${Math.ceil(sheet.offsetHeight * zoom)}px`);
      setPageMetrics(measureSheetPages(sheet, paper));
      setCrossings(findPageCrossings(sheet, paper));
    };

    updateMetrics();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateMetrics);
    });
    const sheet = host.querySelector<HTMLElement>(".sheet");
    if (sheet) observer.observe(sheet);

    window.addEventListener("resize", updateMetrics);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", updateMetrics);
    };
  }, [ir, paper, contentPadding, fontScale, zoom, mobilePane, previewMode, skillsDensity]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveNow().then((ok) => {
          if (ok) toast.success("Resume saved");
        });
        return;
      }
      if (event.key.toLowerCase() === "z") {
        if (shouldDeferUndo(event.target)) return;
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [redo, saveNow, undo]);

  const moveSection = (id: string, direction: -1 | 1) => {
    const from = order.indexOf(id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    const [moved] = next.splice(from, 1);
    if (moved === undefined) return;
    next.splice(to, 0, moved);
    apply({ type: "setField", path: "sectionOrder", value: next });
  };

  const runExport = async (kind: "pdf" | "docx") => {
    setExporting(kind);
    try {
      const filename = sanitizeFilename(output.sectionVisibility.identity === false ? "" : doc.name, "");
      if (kind === "pdf") {
        setExportOpen(false);
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
        window.print();
        toast.success("Use the print dialog — choose “Save as PDF”");
      } else {
        await downloadDocx(output, `${filename}.docx`, { skillsDensity, paperId, contentPadding, fontScale });
        setExportOpen(false);
      }
    } catch (error) {
      console.error(error);
      const message = error instanceof Error && error.message ? error.message : "Export failed";
      toast.error(`${message}. Check the resume content and try again.`);
    } finally {
      setExporting(null);
    }
  };

  const fitToPages = async (
    targetPages: number,
    seed?: { fontScale: number; contentPadding: number },
  ) => {
    let nextFont = seed?.fontScale ?? fontScale;
    let nextPad = seed?.contentPadding ?? contentPadding;
    let currentPages = pageMetrics.pages;
    setSkillsDensity("compact");
    setFontScale(nextFont);
    setContentPadding(nextPad);
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 120)));

    for (let step = 0; step < 12; step++) {
      const sheet = previewHostRef.current?.querySelector<HTMLElement>(".sheet");
      if (sheet) {
        const metrics = measureSheetPages(sheet, paper);
        currentPages = metrics.pages;
        setPageMetrics(metrics);
      }
      if (currentPages <= targetPages) {
        toast.success(`Fitted to ${currentPages} × ${paper.name}`);
        return;
      }
      const suggestion = suggestFitStep({
        currentPages,
        targetPages,
        fontScale: nextFont,
        contentPadding: nextPad,
      });
      if (!suggestion) break;
      nextFont = suggestion.fontScale;
      nextPad = suggestion.contentPadding;
      setFontScale(nextFont);
      setContentPadding(nextPad);
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 120)));
    }
    const sheet = previewHostRef.current?.querySelector<HTMLElement>(".sheet");
    const finalPages = sheet ? measureSheetPages(sheet, paper).pages : currentPages;
    toast.message(
      finalPages <= targetPages
        ? `Fitted to ${finalPages} × ${paper.name}`
        : `Still ${finalPages} pages — try trim modes or hide sections`,
    );
  };

  const applyTrimMode = (mode: "one-page" | "recent-jobs" | "compact-skills") => {
    if (mode === "compact-skills") {
      setSkillsDensity(skillsDensity === "compact" ? "comfortable" : "compact");
      return;
    }
    if (mode === "one-page") {
      setHideExtras(!hideExtras);
      if (!hideExtras) void fitToPages(1, { fontScale: 90, contentPadding: 32 });
      return;
    }
    if (mode === "recent-jobs") {
      setLimitRoles(!limitRoles);
    }
  };

  return (
    <div className="workspace-page" style={cssVars}>
      <header className="workspace-header" role="banner">
        <div className="workspace-header-inner">
          <button type="button" className="brand-lockup" aria-label="Back to library" title="Back to library" onClick={() => setScreen("gallery")}>
            <BrandMark />
            <span className="brand-copy">
              <span className="brand-title">Resume Forge</span>
              <span className="brand-context">
                ← Library · {doc.draftTitle?.trim() || doc.name || "Untitled resume"} <span aria-hidden="true">·</span>{" "}
                {TEMPLATES.find((template) => template.id === doc.template)?.name}
              </span>
            </span>
          </button>

          <div className="workspace-status" aria-live="polite">
            <span className={`status-dot ${dirty ? "is-dirty" : ""}`} aria-hidden="true" />
            {sessionOnly ? "This session only" : dirty ? "Unsaved changes" : formatSavedTime(lastSaved)}
          </div>

          <div className="workspace-actions">
            <Button
              variant="ghost"
              aria-label="Undo"
              title="Undo"
              disabled={!canUndo}
              onClick={undo}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              aria-label="Redo"
              title="Redo"
              disabled={!canRedo}
              onClick={redo}
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button className="action-export" onClick={() => setExportOpen(true)}>
              <Download size={16} aria-hidden="true" /> Export
            </Button>
            <Button
              variant="ghost"
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts"
              onClick={() => setModal("shortcuts")}
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </header>

      <style>{`@page { size: ${paperId === "letter" ? "letter" : "A4"} !important; margin: 0; }`}</style>
      <Dialog open={exportOpen} title="Export resume" onClose={() => setExportOpen(false)}>
        <div className="export-options">
          {review.length > 0 && (
            <div className="review-list">
              <strong>Before you send</strong>
              {review.map(([id, text]) => (
                <button type="button" key={text} onClick={() => editSection(id!)}>{text} →</button>
              ))}
            </div>
          )}
          {hideExtras && <p>One-page mode hides photos, awards, publications and long certification lists.</p>}
          {limitRoles && <p>Only the first three roles appear in PDF and Word.</p>}
          <Button disabled={!!exporting} onClick={() => void runExport("pdf")}>
            <Download size={18} /> Print or save PDF · {paper.name}
          </Button>
          <p>Choose Save as PDF in the print dialog. Check page breaks before sharing.</p>
          <Button variant="secondary" disabled={!!exporting} onClick={() => void runExport("docx")}>
            <FileText size={18} /> Download Word (.docx)
          </Button>
          <p>Editable document. Word may reflow the layout. For portraits, upload a JPG or PNG.</p>
          <Button variant="secondary" onClick={() => { setExportOpen(false); exportJson(); }}>
            <FileJson size={18} /> Back up JSON
          </Button>
          <p>Includes hidden content. Import this file to continue editing on another device.</p>
          <Button variant="ghost" onClick={() => setExportOpen(false)}>Close</Button>
        </div>
      </Dialog>
      <div className="workspace-body" id="main" tabIndex={-1}>
        <nav className="mobile-pane-switcher" aria-label="Workspace view">
          <button type="button" className={mobilePane === "sections" ? "is-active" : ""}
            aria-current={mobilePane === "sections" ? "page" : undefined}
            onClick={() => setMobilePane("sections")}>Sections</button>
          <button
            type="button"
            className={mobilePane === "edit" ? "is-active" : ""}
            aria-current={mobilePane === "edit" ? "page" : undefined}
            onClick={() => setMobilePane("edit")}
          >
            Edit
          </button>
          <button
            type="button"
            className={mobilePane === "preview" ? "is-active" : ""}
            aria-current={mobilePane === "preview" ? "page" : undefined}
            onClick={() => setMobilePane("preview")}
          >
            Preview
          </button>
        </nav>

        <div className="workspace-layout">
          <aside className={`workspace-sidebar ${mobilePane !== "sections" ? "is-mobile-hidden" : ""}`} aria-label="Resume setup">
            <div className="workspace-sidebar-head">
              <div>
                <p className="eyebrow">Build</p>
                <h2 className="panel-title">Sections</h2>
              </div>
              <span className="section-count" aria-label={`${visibleCount} of ${order.length} sections visible`}>
                {visibleCount}/{order.length}
              </span>
            </div>
            <p className="panel-hint">Use arrows to reorder. The eye hides a section from exports.</p>

            <ul className="toc-list" aria-label="Resume sections">
              {order.map((id, index) => {
                const meta = SECTION_CONFIG.find((section) => section.id === id);
                const isVisible = doc.sectionVisibility?.[id] !== false;
                return (
                  <TocItem
                    key={id}
                    label={meta?.label ?? id}
                    required={Boolean(meta?.required)}
                    active={activeSection === id}
                    visible={isVisible}
                    first={index === 0}
                    last={index === order.length - 1}
                    onSelect={() => editSection(id)}
                    onToggleVisible={() =>
                      apply({
                        type: "setField",
                        path: `sectionVisibility.${id}`,
                        value: !isVisible,
                      })
                    }
                    onMove={(direction) => moveSection(id, direction)}
                  />
                );
              })}
            </ul>

            <div className="sidebar-settings">
              <span className="settings-label">Appearance</span>
              <label className="field-stack" htmlFor="theme-select">
                <span className="settings-label">Accent</span>
                <select
                  id="theme-select"
                  className="select-control w-full rounded-xl border bg-white px-3 py-2 text-sm"
                  value={doc.theme}
                  onChange={(event) => apply({ type: "setField", path: "theme", value: event.target.value })}
                >
                  {Object.entries(themes).map(([id, theme]) => (
                    <option key={id} value={id}>
                      {theme.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-stack" htmlFor="template-select">
                <span className="settings-label">Template</span>
                <select
                  id="template-select"
                  className="select-control w-full rounded-xl border bg-white px-3 py-2 text-sm"
                  value={doc.template}
                  onChange={(event) => apply({ type: "setField", path: "template", value: event.target.value })}
                >
                  {TEMPLATES.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </aside>

          <section
            id="editor-panel" tabIndex={-1}
            className={`workspace-editor ${mobilePane !== "edit" ? "is-mobile-hidden" : ""}`}
            aria-label="Resume editor"
          >
            <div className="editor-panel-head">
              <div>
                <p className="eyebrow">Edit content</p>
                <h2 className="panel-title">{activeMeta?.label ?? "Section"}</h2>
              </div>
              <button type="button" className="section-state" title="Toggle section visibility"
                onClick={() => apply({ type: "setField", path: `sectionVisibility.${activeSection}`, value: doc.sectionVisibility?.[activeSection] === false })}>
                {doc.sectionVisibility?.[activeSection] === false ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> Hidden
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" /> Visible
                  </>
                )}
              </button>
            </div>
            <div className="editor-scroll" key={activeSection}>
              <SectionEditor doc={doc} sectionId={activeSection} apply={apply} />
              {activeSection === "photo" && doc.photo.url.startsWith("https://") && !doc.photo.dataUrl.startsWith("data:") && (
                <label className="photo-permission">
                  <input type="checkbox" checked={allowRemotePhoto}
                    onChange={e => setApprovedPhoto(e.target.checked ? doc.photo.url : "")} />
                  Load this URL for preview and PDF. The image host will receive a request.
                </label>
              )}
            </div>
          </section>

          <section
            className={`workspace-preview ${mobilePane !== "preview" ? "is-mobile-hidden" : ""}`}
            aria-label="Resume preview"
          >
            <div className="preview-panel-head">
              <div>
                <p className="eyebrow">Live canvas</p>
                <h2 className="panel-title">Preview resume</h2>
              </div>
              <span className="section-state" data-testid="paper-meta">
                {paper.label} · {Math.round(zoom * 100)}%
              </span>
            </div>
            <div className="page-metrics-bar" role="status" aria-live="polite">
              <div className="page-metrics-main">
                <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                <strong data-testid="page-count-label">{pageSummary}</strong>
                <span className="page-metrics-detail" data-testid="paper-size-detail">
                  Paper {paper.label}
                  {" · "}
                  content ~{Math.round(pageMetrics.heightMm)} mm
                  {pageMetrics.pages > 1
                    ? ` · ${Math.round(pageMetrics.overflowMm)} mm past page 1`
                    : " · fits on one page"}
                </span>
              </div>
              {crossings.length > 0 ? (
                <p className="page-metrics-hint" data-testid="overflow-warnings">
                  Crosses a page edge:{" "}
                  {crossings
                    .slice(0, 4)
                    .map((c) => `${c.label} (p.${c.crossesPage})`)
                    .join(" · ")}
                  {crossings.length > 4 ? ` · +${crossings.length - 4} more` : ""}
                </p>
              ) : null}
              {pageMetrics.pages >= 3 ? (
                <p className="page-metrics-hint">
                  Long resume — use Fit to 2 pages, compact skills, or filter older roles.
                </p>
              ) : null}
            </div>
            <div className="preview-toolbar">
              <label className="range-control" htmlFor="paper-select">
                Paper
                <select
                  id="paper-select"
                  className="select-control rounded-lg border bg-white px-2 py-1 text-xs"
                  value={paperId}
                  onChange={(event) => setPaperId(event.target.value as PaperId)}
                >
                  <option value="a4">A4</option>
                  <option value="letter">Letter</option>
                </select>
              </label>
              <Button variant="ghost" aria-label="Zoom out" title="Zoom out" onClick={() => { setPreviewMode("inspect"); setZoom(zoom - 0.05); }}>
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
              </Button>
              <span className="preview-zoom">{Math.round(zoom * 100)}%</span>
              <Button variant="ghost" aria-label="Zoom in" title="Zoom in" onClick={() => { setPreviewMode("inspect"); setZoom(zoom + 0.05); }}>
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant={previewMode === "fit" ? "primary" : "secondary"}
                className="!min-h-9 !rounded-lg !px-2.5 !py-1.5 text-xs"
                onClick={() => {
                  setPreviewMode("fit");
                  requestAnimationFrame(fitPreview);
                }}
              >
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" /> Fit width
              </Button>
              <Button
                variant={previewMode === "inspect" ? "primary" : "secondary"}
                className="!min-h-9 !rounded-lg !px-2.5 !py-1.5 text-xs"
                onClick={() => {
                  setPreviewMode("inspect");
                  setZoom(1);
                }}
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" /> Full size
              </Button>
            </div>
            <details className="layout-options">
              <summary>Page layout &amp; fitting{hideExtras ? " · Extras hidden" : ""}{limitRoles ? " · First 3 roles only" : ""}</summary>
              <div className="preview-toolbar">
              <Button
                variant={showPageGuides ? "primary" : "secondary"}
                className="!min-h-9 !rounded-lg !px-2.5 !py-1.5 text-xs"
                aria-pressed={showPageGuides}
                onClick={() => setShowPageGuides((value) => !value)}
              >
                <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                {showPageGuides ? "Hide guides" : "Show guides"}
              </Button>
              <Button
                variant="secondary"
                className="!min-h-9 !rounded-lg !px-2.5 !py-1.5 text-xs"
                onClick={() => void fitToPages(2)}
              >
                Fit to 2 pages
              </Button>
              <Button
                variant="secondary"
                className="!min-h-9 !rounded-lg !px-2.5 !py-1.5 text-xs"
                onClick={() => void fitToPages(1)}
              >
                Fit to 1 page
              </Button>
              <Button
                variant={skillsDensity === "compact" ? "primary" : "secondary"}
                className="!min-h-9 !rounded-lg !px-2.5 !py-1.5 text-xs"
                onClick={() => applyTrimMode("compact-skills")}
              >
                Compact skills
              </Button>
              <Button
                variant="secondary"
                className="!min-h-9 !rounded-lg !px-2.5 !py-1.5 text-xs"
                onClick={() => applyTrimMode("recent-jobs")}
                disabled={!limitRoles && doc.jobs.length <= 3}
                aria-pressed={limitRoles}
              >
                {limitRoles ? "Show all roles" : "First 3 roles only"}
              </Button>
              <Button
                variant="secondary"
                className="!min-h-9 !rounded-lg !px-2.5 !py-1.5 text-xs"
                onClick={() => applyTrimMode("one-page")}
              >
                {hideExtras ? "Show extras" : "Hide extras & fit"}
              </Button>
              <Button
                variant="ghost"
                className="!min-h-9 !rounded-lg !px-2.5 !py-1.5 text-xs"
                onClick={() => {
                  setHideExtras(false);
                  setLimitRoles(false);
                  setContentPadding(48);
                  setFontScale(100);
                  setSkillsDensity(defaultSkillsDensity(doc));
                  setPreviewMode("fit");
                  requestAnimationFrame(fitPreview);
                  toast.success("Preview layout reset");
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset
              </Button>
              <span className="preview-toolbar-divider" aria-hidden="true" />
              <label className="range-control" htmlFor="content-padding">
                Margins
                <input
                  id="content-padding"
                  type="range"
                  min={24}
                  max={64}
                  step={4}
                  value={contentPadding}
                  onChange={(event) => setContentPadding(Number(event.target.value))}
                />
                <span className="range-value">{contentPadding}</span>
              </label>
              <label className="range-control" htmlFor="font-scale">
                Font
                <input
                  id="font-scale"
                  type="range"
                  min={85}
                  max={115}
                  step={5}
                  value={fontScale}
                  onChange={(event) => setFontScale(Number(event.target.value))}
                />
                <span className="range-value">{fontScale}%</span>
              </label>
            </div>
            </details>
            <div ref={previewHostRef} className={`preview-stage ${previewMode === "inspect" ? "is-inspecting" : ""}`}>
              <ResumePreview
                ir={ir}
                zoom={zoom}
                contentPadding={contentPadding}
                fontScale={fontScale}
                pageCount={pageMetrics.pages}
                showPageGuides={showPageGuides}
                paperId={paperId}
                onSectionClick={editSection}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
