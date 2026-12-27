import { expect, test } from "@playwright/test";

test("gallery loads three inert examples without third-party requests", async ({ page, baseURL }) => {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.origin !== new URL(baseURL!).origin) external.push(url.href);
  });
  await page.goto("./");
  for (const id of ["ats", "sidebar", "compact"]) {
    const card = page.locator(`[data-layout="${id}"]`);
    const sheet = card.locator(`[inert] [data-template="${id}"] .sheet`);
    await expect(sheet).toContainText("Maya Chen");
    const size = await sheet.locator("h2").first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
    expect(size).toBeGreaterThan(10);
    expect(size).toBeLessThan(24);
  }
  await expect(page.getByRole("link", { name: "Portfolio" })).toHaveCount(0);
  expect(external).toEqual([]);
});

test("small-screen library supports search, reopen and cancel deletion", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("./");
  await page.getByRole("button", { name: "Load sample with ATS Single Column" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("Maya Chen");
  await page.locator(".brand-lockup").click();
  const open = page.getByRole("button", { name: /Open Maya Chen/ });
  await expect(open).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const search = page.getByRole("searchbox");
  await search.fill("Something else");
  await expect(open).toHaveCount(0);
  await search.fill("MAYA");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: /Delete Maya Chen/ }).click();
  await open.click();
  await expect(page.getByLabel("Full name")).toHaveValue("Maya Chen");
});
