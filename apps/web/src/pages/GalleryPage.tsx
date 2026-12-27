import { useEffect, useRef, useState } from "react";
import { documentToIr, ResumePreview, TEMPLATES } from "@resume/templates";
import { sampleResume, type TemplateId } from "@resume/core";
import { Button } from "@resume/ui";
import { ArrowUpRight, Copy, FileText, HardDrive, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "../components/Brand";
import { useAppStore } from "../lib/store";

const descriptions: Record<TemplateId, string> = {
  sidebar: "Keep skills and contact details beside your work history.",
  ats: "A simple reading order for job application portals.",
  compact: "Tighter spacing for a longer list of roles and projects.",
};

const example = sampleResume();
const templates = TEMPLATES.map((template) => ({
  ...template,
  ir: documentToIr({ ...example, template: template.id }),
}));

function TemplateCard({ template }: { template: (typeof templates)[number] }) {
  const startBlank = useAppStore((s) => s.startBlank);
  const startSample = useAppStore((s) => s.startSample);
  const host = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.36);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setZoom(entry.contentRect.width / (210 * 96 / 25.4));
    });
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <li className="template-card" data-layout={template.id}>
      <div className="template-art" inert aria-hidden="true">
        <div className="template-paper" ref={host}>
          <ResumePreview ir={template.ir} zoom={zoom} showPageGuides={false} />
        </div>
      </div>
      <div className="template-info">
        <h3>{template.name}</h3>
        <p>{descriptions[template.id]}</p>
        <div className="template-actions">
          <Button aria-label={`Start blank with ${template.name}`} onClick={() => void startBlank(template.id)}>
            Start blank <ArrowUpRight size={16} aria-hidden="true" />
          </Button>
          <Button variant="secondary" aria-label={`Load sample with ${template.name}`} onClick={() => void startSample(template.id)}>
            Load sample
          </Button>
        </div>
      </div>
    </li>
  );
}

function Library() {
  const resumes = useAppStore((s) => s.resumes);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);
  const openResume = useAppStore((s) => s.openResume);
  const duplicateResume = useAppStore((s) => s.duplicateResume);
  const deleteResume = useAppStore((s) => s.deleteResume);
  const [query, setQuery] = useState("");

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  if (!resumes.length) return null;
  const matches = resumes.filter((r) => r.title.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section aria-labelledby="library-title" className="library">
      <div className="library-head">
        <h2 id="library-title">Your resumes</h2>
        <label>
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search your resumes" placeholder="Search by name" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      {!matches.length && <p role="status">No matching resumes. Try another name.</p>}
      <ul>
        {matches.map((r) => (
          <li key={r.id}>
            <button className="draft" onClick={() => void openResume(r.id)} aria-label={`Open ${r.title}`}>
              <FileText size={22} aria-hidden="true" />
              <span>
                <strong>{r.title}</strong>
                <small>{TEMPLATES.find((t) => t.id === r.template)?.name} · {new Date(r.updatedAt).toLocaleString()}</small>
              </span>
            </button>
            <Button variant="ghost" aria-label={`Duplicate ${r.title}`} title="Duplicate" onClick={() => void duplicateResume(r.id)}>
              <Copy size={17} aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              aria-label={`Delete ${r.title}`}
              title="Delete"
              onClick={() => {
                if (window.confirm(`Permanently delete “${r.title}” from this browser?`)) void deleteResume(r.id);
              }}
            >
              <Trash2 size={17} aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GalleryPage() {
  const sessionOnly = useAppStore((s) => s.sessionOnly);
  const setModal = useAppStore((s) => s.setModal);
  const importJsonFile = useAppStore((s) => s.importJsonFile);
  const fileInput = useRef<HTMLInputElement>(null);

  const onImport = async (file: File) => {
    try {
      if (await importJsonFile(file)) toast.success("Resume imported");
    } catch {
      toast.error("Could not import this file. Choose a JSON backup from Resume Forge or Resume Builder.");
    }
  };

  return (
    <div className="gallery">
      <header>
        <div className="gallery-width">
          <h1><BrandMark />Resume Forge</h1>
          <nav aria-label="Product">
            <Button variant="ghost" onClick={() => setModal("about")}>About</Button>
            <Button variant="ghost" onClick={() => setModal("privacy")}>Privacy</Button>
            <Button variant="secondary" onClick={() => fileInput.current?.click()}>
              <Upload size={16} aria-hidden="true" /> Import JSON
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void onImport(file);
              }}
            />
          </nav>
        </div>
      </header>

      <main id="main" className="gallery-width">
        <Library />
        <section aria-labelledby="new-title">
          <div className="gallery-intro">
            <div>
              <h2 id="new-title">Start with a <em>template</em></h2>
              <p>Choose a layout now, change it anytime. Export to PDF or Word.</p>
            </div>
            <button onClick={() => setModal("privacy")}>
              <HardDrive size={17} aria-hidden="true" /> {sessionOnly ? "This session only" : "Stored in this browser"}
            </button>
          </div>
          <ul className="template-grid">
            {templates.map((template) => <TemplateCard key={template.id} template={template} />)}
          </ul>
        </section>
        <footer>Moving between devices? Export a JSON backup, then use Import JSON to pick up where you left off.</footer>
      </main>
    </div>
  );
}
