# Resume Forge release criteria

Baseline da1f1ef, before implementation. Each check earns 5 points only with evidence. The release target is 95/100 with no known data loss, broken core journey, failing quality job or unresolved high severity finding. A failed deployment means an unreleased build regardless of score.

| Area | Checks in order | Baseline |
|---|---|---:|
| Drafts | Local library exists, unfinished contact data reopens, same-ID import preserves original, switching before debounce preserves edits, failed migration retains original | 5/25 |
| Editing | Blank to live preview, mobile section controls at 320px, role filter preserves source, actionable checks for missing contact or identity | 5/20 |
| Output | Legacy JSON renders, desktop Word download, PDF honors both paper sizes, skills follow order and density, Word XML has verified content and geometry | 5/25 |
| Experience | Distinct accurate template previews, no third-party requests on startup, initial JS under 180 kB gzip | 0/15 |
| Delivery | Frozen install and build, root unit suite runs, workspace typecheck passes | 5/15 |

Total 20/100 measures these selected acceptance checks, not a market percentile. Production Vite entry was 787.11 kB (229.55 gzip). All 3 existing smoke cases passed on system Chromium. Root test could not resolve vitest and template typecheck failed TS2307. Use the pinned pnpm version for clean CI reproduction.

## Priorities and references

1. Restore reproducible checks and protect existing work before extending the editor.
2. Make gallery examples match output, and support a complete keyboard or narrow-screen editing and download journey.
3. Verify content and paper dimensions in generated files. Keep editing and JSON backups independent of print filters.
4. Recheck the integrated branch and review remaining failure modes before release.

[Reactive Resume](https://rxresu.me/) offers PDF and Word alongside writing and checking. [Overleaf](https://www.overleaf.com/gallery/tagged/cv) shows real examples for template selection. Preserve a browser-local workflow and surface useful omissions without inventing a hiring score. Follow [Harvard career guidance](https://careerservices.fas.harvard.edu/resources/create-a-strong-resume/) on clarity and specificity. Use [WCAG reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) for the 320 CSS pixel target and [MDN paged media](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@page) for print sizing.

## Integrated evidence

| Area | Before | After | Evidence |
|---|---:|---:|---|
| Drafts | 5 | 25 | Storage and store tests check unfinished edits, import IDs, queued saves, interrupted migration and stale tabs. |
| Editing | 5 | 20 | Chromium covers blank editing, 320px section controls, a four-role backup under a three-role filter, and review links. |
| Output | 5 | 25 | Browser downloads, A4 and Letter PDF MediaBox checks, IR tests and decompressed DOCX assertions. |
| Experience | 0 | 15 | Real inert sample sheets, gallery network assertion and initial entry below 180 kB gzip. |
| Delivery | 5 | 15 | Frozen install, production build, workspace typecheck and root tests pass. |
| Total | 20 | 100 | All 20 defined checks passed locally. |

The integrated build measured 128.83 kB initial JS gzip with a separate 106.20 kB Word chunk. The initial run of the integrated suite passed 46 unit tests and 13 Chromium scenarios. The command benchmark in packages/core/src/__tests__/typingBenchmark.ts measures the median of 15 batches of 50 contact changes with a 4 MB photo string. In the same workspace it fell from 220.350 ms to 0.036 ms. It excludes browser rendering, React and storage.

This score covers the listed acceptance checks only. Browser tests use Chromium with desktop and narrow viewports. They do not establish cross-browser parity, physical printer behavior, assistive technology conformance or exact pagination in desktop Word. Review final page breaks in the print dialog. The suite inspects Word XML and includes no live recruiting-system certification.
