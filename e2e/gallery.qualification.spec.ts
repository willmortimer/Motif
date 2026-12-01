import { expect, test } from "@playwright/test";

test("parameter edits survive workspace tabs", async ({ page }) => {
  await page.goto("/design/kage-mark/default");
  const ink = page.getByLabel("ink");
  await expect(ink).toBeVisible();
  await ink.fill("#ff00aa");
  await expect(ink).toHaveValue("#ff00aa");

  await page.getByRole("tab", { name: "Inspect" }).click();
  await expect(page.getByRole("tab", { name: "Inspect" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByRole("tab", { name: "Design" }).click();
  await expect(page.getByLabel("ink")).toHaveValue("#ff00aa");
});

test("compare records an overlay preference", async ({ page }) => {
  await page.goto(
    "/compare?left=kage-mark/default&right=kage-mark/presentation",
  );
  await page.getByRole("tab", { name: "Overlay" }).click();
  await expect(page.getByRole("tab", { name: "Overlay" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator("img").first()).toBeVisible();
  await page.getByRole("button", { name: "Record preference" }).click();
  await expect(page.getByRole("status")).toContainText("kage-mark/default");
});
