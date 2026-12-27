import { test, expect } from "@playwright/test";

test("unfinished contact details reopen and imported photos stay private", async ({ page }) => {
  const requests: string[] = [];
  await page.route("https://photo.example/**", async (route) => {
    requests.push(route.request().url());
    await route.abort();
  });
  await page.goto("./");
  await page.locator('input[type="file"][accept*="json"]').first().setInputFiles({
    name: "partial.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      backupFormat: "resume-forge-draft-v1",
      name: "Ada",
      contact: { email: "ada@" },
      photo: { enabled: true, url: "https://photo.example/private.png" },
    })),
  });
  await expect(page.getByLabel("Full name")).toHaveValue("Ada");
  await page.reload();
  await expect(page.getByLabel("Full name")).toHaveValue("Ada");
  await expect(page.getByLabel("Resume preview")).toContainText("ada@");
  expect(requests).toEqual([]);
});

test("editing remains available when browser storage is blocked", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", { value: undefined }));
  await page.goto("./");
  await expect(page.getByText("Browser storage is unavailable.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /blank/i }).first().click();
  await page.getByLabel("Full name").fill("Grace Hopper");
  await expect(page.getByLabel("Resume preview")).toContainText("Grace Hopper");
});
