import { applyCommand } from "../commands/applyCommand.js";
import { sampleResume } from "../sample.js";

// In packages/core run:
// pnpm exec tsc --rootDir src --outDir dist && node dist/__tests__/typingBenchmark.js
// Measure command processing only, excluding rendering and persistence.
const original = sampleResume();
original.photo = { enabled: true, dataUrl: "data:image/jpeg;base64," + "A".repeat(4_000_000), url: "" };

function timeBatch() {
  let doc = original;
  const start = performance.now();
  for (let i = 1; i <= 50; i++) {
    doc = applyCommand(doc, { type: "setField", path: "contact.email", value: "a".repeat(i) });
  }
  const elapsed = performance.now() - start;
  if (doc.contact.email.length !== 50) throw new Error("Lost an edit");
  return elapsed;
}

for (let i = 0; i < 3; i++) timeBatch();
const samples = Array.from({ length: 15 }, timeBatch).sort((a, b) => a - b);
console.log(`50 edits with a 4 MB portrait data URL, median of 15 batches: ${samples[7]!.toFixed(3)} ms`);
