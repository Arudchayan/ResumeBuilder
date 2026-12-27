import type { ResumeDocument, TemplateId } from "@resume/core";
import { ensureSectionOrder, SECTION_CONFIG } from "@resume/core";

import type { SkillsDensity } from "../preview/layoutAssist.js";

/** Intermediate representation shared by preview, DOCX, and print. */
export type IrBlock =
  | { type: "heading"; level: 1 | 2; text: string; sectionId?: string }
  | { type: "accentBar"; sectionId?: string }
  | { type: "paragraph"; text: string; compact?: boolean; muted?: boolean; sectionId?: string }
  | { type: "kv"; label: string; value: string; sectionId?: string }
  | { type: "link"; label: string; href: string; sectionId?: string }
  | { type: "photo"; src: string; sectionId?: string }
  | {
      type: "entry";
      title: string;
      subtitle?: string;
      meta?: string;
      /** Optional bold subsection titles paired with following bullets */
      subsections?: { title?: string; bullets: string[] }[];
      body?: string[];
      url?: string;
      sectionId?: string;
    }
  | { type: "lineItem"; text: string; muted?: string; sectionId?: string };

interface IrColumn {
  id: string;
  blocks: IrBlock[];
}

export interface LayoutIr {
  templateId: TemplateId;
  themeId: string;
  columns: IrColumn[];
}

interface TemplateManifest {
  id: TemplateId;
  name: string;
  description: string;
  previewAccent: string;
}

function visible(doc: ResumeDocument, id: string) {
  return doc.sectionVisibility?.[id] !== false;
}

function dateRange(start?: string, end?: string) {
  if (!start && !end) return "";
  return [start, end].filter(Boolean).join(" — ");
}

export interface LayoutOptions {
  skillsDensity?: SkillsDensity;
  allowRemotePhoto?: string;
}

// Live edits can contain incomplete URLs before a saved document is validated.
function webUrl(value: string) {
  const raw = value.trim();
  if (!raw || /\s/.test(raw)) return;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    return;
  }
}

function buildColumn(doc: ResumeDocument, target: "aside" | "main", options: LayoutOptions): IrBlock[] {
  const blocks: IrBlock[] = [];
  const push = (block: IrBlock) => blocks.push(block);
  const sidebar = doc.template === "sidebar";
  const asideSections = new Set(["photo", "contact", "skills"]);
  // Legacy drafts may have partial or duplicate section lists.
  const order = new Set([...ensureSectionOrder(doc), ...SECTION_CONFIG.map(({ id }) => id)]);
  for (const sectionId of order) {
    if (!visible(doc, sectionId)) continue;
    if ((sidebar && asideSections.has(sectionId)) !== (target === "aside")) continue;
    const start = blocks.length;
    switch (sectionId) {
      case "photo": {
        if (!sidebar || !doc.photo.enabled) break;
        const src = doc.photo.dataUrl;
        const local = /^data:image\/(png|jpeg|gif|webp|avif|bmp);base64,/i.test(src);
        // Consent is scoped to one exact address, even during deferred renders.
        const approved = options.allowRemotePhoto === doc.photo.url && doc.photo.url.startsWith("https://");
        const safe = local ? src : approved ? webUrl(doc.photo.url) : undefined;
        if (safe) push({ type: "photo", src: safe, sectionId });
        break;
      }
      case "identity":
        if (doc.name.trim()) push({ type: "heading", level: 1, text: doc.name, sectionId });
        if (doc.headline.trim()) push({ type: "paragraph", text: doc.headline, muted: true, sectionId });
        if (doc.name.trim() || doc.headline.trim()) push({ type: "accentBar", sectionId });
        if (doc.summary.trim()) {
          push({ type: "heading", level: 2, text: "Profile", sectionId });
          push({ type: "paragraph", text: doc.summary, sectionId });
        }
        break;
      case "contact": {
        const details = [
          ["Location", doc.contact.location],
          ["Phone", doc.contact.phone],
          ["Email", doc.contact.email],
        ] as const;
        const fields = details.filter(([, value]) => value.trim());
        if (sidebar && fields.length) {
          push({ type: "heading", level: 2, text: "Details", sectionId });
          for (const [label, value] of fields) push({ type: "kv", label, value, sectionId });
        } else if (fields.length) {
          push({ type: "paragraph", text: fields.map(([, value]) => value).join("  ·  "), sectionId });
        }
        const links = doc.links.filter((link) => link.url.trim());
        if (sidebar && links.length) push({ type: "heading", level: 2, text: "Links", sectionId });
        for (const link of links) {
          const href = webUrl(link.url);
          if (href) push({ type: "link", href, label: sidebar && link.label.trim() ? link.label : link.url, sectionId });
          else push({ type: "paragraph", text: link.url, sectionId });
        }
        break;
      }
      case "skills": {
        const skills = doc.skills.filter((skill) => skill.trim());
        if (!skills.length) break;
        push({ type: "heading", level: 2, text: "Skills", sectionId });
        const compact = options.skillsDensity === "compact" || doc.template === "compact";
        push({ type: "paragraph", text: skills.join(compact ? ", " : "  ·  "), sectionId, compact });
        break;
      }

      case "employment":
        if (!doc.jobs.length) break;
        push({ type: "heading", level: 2, text: "Employment History", sectionId });
        for (const job of doc.jobs) {
          if (![job.role, job.company, job.location, job.start, job.end].some((v) => v.trim()) &&
              !job.sections.some((s) => s.title.trim() || s.bullets.some((v) => v.trim()))) continue;
          push({
            type: "entry",
            title: job.role,
            subtitle: [job.company, job.location].filter(Boolean).join(", "),
            meta: dateRange(job.start, job.end),
            subsections: (job.sections || []).map((s) => ({
              title: s.title || undefined,
              bullets: (s.bullets || []).filter((b) => b && b.trim()),
            })),
            sectionId,
          });
        }
        break;
      case "projects":
        if (!doc.projects.length) break;
        push({ type: "heading", level: 2, text: "Projects", sectionId });
        for (const p of doc.projects) {
          if (!Object.values(p).some((v) => v.trim())) continue;
          push({
            type: "entry",
            title: p.title,
            meta: dateRange(p.start, p.end),
            body: [
              ...(p.description ? [p.description] : []),
              ...(p.tech ? [`Tech: ${p.tech}`] : []),
            ],
            url: webUrl(p.url),
            sectionId,
          });
        }
        break;
      case "edus":
        if (!doc.edus.length) break;
        push({ type: "heading", level: 2, text: "Education", sectionId });
        for (const e of doc.edus) {
          if (!Object.values(e).some((v) => v.trim())) continue;
          push({
            type: "lineItem",
            text: [e.degree, e.school].filter(Boolean).join(" — "),
            muted: e.when ? `(${e.when})` : undefined,
            sectionId,
          });
        }
        break;
      case "certs":
        if (!doc.certs.length) break;
        push({ type: "heading", level: 2, text: "Certifications", sectionId });
        for (const c of doc.certs) {
          if (!Object.values(c).some((v) => v.trim())) continue;
          push({
            type: "lineItem",
            text: [c.title, c.org].filter(Boolean).join(" — "),
            muted: c.when ? `(${c.when})` : undefined,
            sectionId,
          });
        }
        break;
      case "languages":
        if (!doc.languages.length) break;
        push({ type: "heading", level: 2, text: "Languages", sectionId });
        for (const lang of doc.languages) {
          if (!Object.values(lang).some((v) => v.trim())) continue;
          push({
            type: "lineItem",
            text: lang.name,
            muted: lang.level ? `— ${lang.level}` : undefined,
            sectionId,
          });
        }
        break;
      case "publications":
        if (!doc.publications.length) break;
        push({ type: "heading", level: 2, text: "Publications", sectionId });
        for (const p of doc.publications) {
          if (!Object.values(p).some((v) => v.trim())) continue;
          push({
            type: "entry",
            title: p.title,
            subtitle: p.publisher,
            meta: p.when,
            url: webUrl(p.url),
            sectionId,
          });
        }
        break;
      case "awards":
        if (!doc.awards.length) break;
        push({ type: "heading", level: 2, text: "Awards & Honors", sectionId });
        for (const a of doc.awards) {
          if (!Object.values(a).some((v) => v.trim())) continue;
          push({
            type: "lineItem",
            text: [a.title, a.issuer].filter(Boolean).join(" — "),
            muted: a.when ? `(${a.when})` : undefined,
            sectionId,
          });
        }
        break;
      default:
        break;
    }
    // A newly added empty row must not create an orphan heading.
    if (blocks.length === start + 1 && blocks[start]?.type === "heading" && blocks[start].level === 2) {
      blocks.pop();
    }
  }
  return blocks;
}

export function documentToIr(doc: ResumeDocument, options: LayoutOptions = {}): LayoutIr {
  const templateId = doc.template;

  if (templateId === "sidebar") {
    return {
      templateId,
      themeId: doc.theme,
      columns: [
        { id: "aside", blocks: buildColumn(doc, "aside", options) },
        { id: "main", blocks: buildColumn(doc, "main", options) },
      ],
    };
  }

  const blocks = buildColumn(doc, "main", options);
  return {
    templateId,
    themeId: doc.theme,
    columns: [{ id: "main", blocks }],
  };
}

export const TEMPLATES: TemplateManifest[] = [
  {
    id: "sidebar",
    name: "Classic Sidebar",
    description: "A shaded column for contact details, skills and an optional portrait.",
    previewAccent: "#14b8a6",
  },
  {
    id: "ats",
    name: "ATS Single Column",
    description: "One column with clear headings and visible web addresses.",
    previewAccent: "#334155",
  },
  {
    id: "compact",
    name: "Compact Modern",
    description: "Tighter spacing and inline dates for a longer work history.",
    previewAccent: "#1d4ed8",
  },
];
