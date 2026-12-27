# Resume Forge

[Open Resume Forge](https://arudchayan.github.io/ResumeBuilder/) to write a resume in your browser. No account is required. Choose a blank layout, try a fictional sample, or import a JSON backup.

## Prepare an application

1. Enter your name, headline and contact details. Give the draft a library title for the job you are targeting. Only the applicant name appears in the resume.
2. Use the section arrows to reorder entries and the eye to hide a section. Classic Sidebar groups contact information, skills and an optional portrait in a separate column. ATS Single Column keeps a linear reading order. Compact Modern fits denser text.
3. Click the live page to jump to a section. On small screens use Sections, Edit and Preview. Page layout controls affect the current session. Filtering to three roles keeps the original work history in the draft.
4. Choose Export. Follow any review prompts or continue to your chosen format.

| Format | What to expect |
|---|---|
| PDF | Choose Save as PDF in the print dialog. Check the paper size and final page breaks. The live count is an estimate. |
| Word | Editable DOCX with paper, margin and type settings. Word can reflow text. Use JPG or PNG for portraits. Remote and WebP portraits are omitted. |
| JSON | A complete draft including hidden sections, library title and uploaded photo. Keep it private. Import creates a separate draft. |

## Storage and recovery

Drafts live in IndexedDB on this browser and origin. Clearing site data or closing a private session can erase them. Save a JSON backup before changing devices. When storage is unavailable the app shows a session-only notice. Export before closing the tab. If two tabs change the same draft, conflicting edits are saved separately.

The importer accepts files up to 10 MB, with up to 1,000 skills and 1,000 bullets per role focus. An oversized recovery download may need trimming before import. Older Resume Builder drafts migrate from localStorage on first use. A failed write leaves the source available for retry. Invalid legacy content is copied to resume_draft_quarantine_v2 for manual recovery.

Loading a remote portrait requires consent and sends a request to the image host. Local editing and export run on the device.

## Development

Use Node 22.12+ and pnpm 9.15.0. The dev app runs at [localhost](http://localhost:3000/ResumeBuilder/). The Vite base path matches the GitHub Pages repository name.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Run the checks from the workspace root.

```sh
pnpm build
pnpm typecheck
pnpm test
pnpm --filter @resume/web exec playwright install chromium
pnpm test:e2e
```

The React app in apps/web owns the gallery, editor and autosave queue. Packages separate the document schema and undo history (core), IndexedDB (storage), shared layout model and print preview (templates), Word generation (export) and interface primitives (ui). The Word generator loads on demand.

See [release criteria](QUALITY.md) for measurements and validation scope. GitHub Actions runs checks on pull requests and publishes passing main builds to Pages.

MIT license.
