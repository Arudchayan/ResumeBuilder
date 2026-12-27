import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("mobile editing, section controls, preview and export review at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("./");
  await page.getByRole("button", { name: /Start blank/ }).first().click();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByLabel("Full name").fill("Sam Rivera");
  for (const pane of ["Edit", "Sections", "Preview"]) {
    await button(pane).click();
    if (pane === "Sections") {
      await page.locator("#template-select").selectOption("ats");
      await button("Move Skills up").click();
      await button("Hide Skills").click();
      await button("Hide Identity").click();
      await button("Show Identity").click();
      await expect(button("Show Skills")).toBeVisible();
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
  await expect(page.locator(".workspace-preview .sheet")).toContainText("Sam Rivera");
  await expect.poll(async () => (await page.locator(".workspace-preview .sheet").boundingBox())!.width).toBeLessThan(300);
  await expect.poll(async () => (await page.locator(".preview-stage").boundingBox())!.height).toBeLessThan(500);
  await button("Export").click();
  await expect(button("Back up JSON")).toBeVisible();
  await page.getByText("Add an email or phone number").click();
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
});

test("role filter affects output only, Word downloads and full JSON survives", async ({ page }) => {
  await page.goto("./");
  const jobs = ["Director", "Manager", "Analyst", "Intern"].map(role => ({ role, company: "Example" }));
  await page.locator('input[accept*="json"]').setInputFiles({
    name: "resume.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ name: "Sam", jobs })),
  });
  const preview = page.locator(".workspace-preview .sheet");
  await expect(preview).toContainText("Intern");
  await page.locator(".layout-options summary").click();
  await page.getByRole("button", { name: "First 3 roles only" }).click();
  await expect(preview).not.toContainText("Intern");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const backup = page.waitForEvent("download");
  await page.getByText("Back up JSON").click();
  expect(JSON.parse(await readFile(await (await backup).path(), "utf8")).jobs).toHaveLength(4);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const word = page.waitForEvent("download");
  await page.getByText("Download Word").click();
  const file = await word;
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  expect((await readFile(await file.path())).toString("ascii", 0, 2)).toBe("PK");
  await page.getByRole("button", { name: "Show all roles" }).click();
  await expect(preview).toContainText("Intern");
});

test("Chromium prints one page of the requested size without editor chrome", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Start blank with Classic Sidebar" }).click();
  await page.getByLabel("Full name").fill("Sam Rivera");
  for (const [paper, width, height] of [["a4", 595, 842], ["letter", 612, 792]] as const) {
    await page.locator("#paper-select").selectOption(paper);
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".workspace-header")).toBeHidden();
    await expect(page.locator(".workspace-preview .sheet")).toContainText("Sam Rivera");
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
    const boxes = Array.from(pdf.matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g));
    expect(boxes).toHaveLength(1);
    expect(Math.abs(Number(boxes[0]![1]) - width)).toBeLessThan(2);
    expect(Math.abs(Number(boxes[0]![2]) - height)).toBeLessThan(2);
    await page.emulateMedia({ media: "screen" });
  }
});

test("export review helps restore a hidden identity", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: /Load sample/ }).first().click();
  await page.getByRole("button", { name: "Hide Identity" }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByText("Identity is hidden").click();
  await page.getByRole("button", { name: "Hidden", exact: true }).click();
  await expect(page.locator(".workspace-preview .sheet")).toContainText("Maya Chen");
});

test("a tailored copy has a private library title and keeps the applicant name", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: /Load sample/ }).first().click();
  await page.locator(".brand-lockup").click();
  await page.getByRole("button", { name: "Duplicate Maya Chen" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("Maya Chen");
  await expect(page.getByLabel("Library title")).toHaveValue("Maya Chen (copy)");
  await page.getByLabel("Library title").fill("Transit application");
  await expect(page.locator(".workspace-preview .sheet")).not.toContainText("Transit application");
  await page.locator(".brand-lockup").click();
  await expect(page.getByRole("button", { name: "Open Transit application" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Maya Chen" })).toBeVisible();
});

test("keyboard access to exports and return to library", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: /Start blank/ }).first().press("Enter");
  const open = page.getByRole("button", { name: "Export", exact: true });
  await open.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await page.getByRole("button", { name: "Back to library" }).press("Enter");
  await expect(page.getByRole("searchbox")).toBeVisible();
});

test("a delayed portrait cannot follow the applicant into another draft", async ({ page }) => {
  await page.addInitScript(() => {
    FileReader.prototype.readAsDataURL = function () {
      Object.defineProperty(this, "result", { value: "data:image/png;base64,AA==" });
      window.addEventListener("finish-portrait", () => this.dispatchEvent(new ProgressEvent("load")), { once: true });
    };
  });
  await page.goto("./");
  const blank = page.getByRole("button", { name: /Start blank with Classic/ });
  await blank.click();
  await page.getByRole("button", { name: "Photo", exact: true }).click();
  await page.getByLabel("Upload resume photo").setInputFiles({
    name: "portrait.png", mimeType: "image/png", buffer: Buffer.from([0]),
  });
  await page.getByRole("button", { name: "Back to library" }).click();
  await blank.click();
  await page.getByLabel("Full name").fill("Sam Rivera");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-portrait")));
  await page.getByRole("button", { name: "Hide Identity" }).click();
  await expect(page.locator(".workspace-preview img")).toHaveCount(0);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByText("Download Word").click();
  expect((await download).suggestedFilename()).toBe("resume.docx");
});
