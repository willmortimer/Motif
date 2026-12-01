import { expect, test } from "@playwright/test";

const DESIGN_ALT = "kage-mark/default";

async function readArtboardSvg(page: import("@playwright/test").Page): Promise<string> {
  const img = page.locator(`img[alt="${DESIGN_ALT}"]`);
  await expect(img).toBeVisible();
  return img.evaluate(async (node) => {
    const element = node as HTMLImageElement;
    const response = await fetch(element.src);
    return response.text();
  });
}

async function waitForStableRevision(page: import("@playwright/test").Page): Promise<string> {
  const revision = page.getByTestId("design-revision");
  await expect(revision).not.toHaveText("Revision pending", { timeout: 20_000 });
  const text = (await revision.textContent()) ?? "";
  const match = /^Revision\s+([a-f0-9]{64})$/.exec(text.trim());
  if (!match?.[1]) {
    throw new Error(`Unexpected revision status: ${text}`);
  }
  return match[1];
}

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

test("ink edit updates rendered artwork and revision", async ({ page }) => {
  await page.goto("/design/kage-mark/default");
  const revision = page.getByTestId("design-revision");
  await waitForStableRevision(page);
  const revisionBefore = (await revision.textContent()) ?? "";

  const ink = page.getByLabel("ink");
  await ink.fill("#ff00aa");

  await expect(revision).not.toHaveText(revisionBefore, { timeout: 20_000 });
  const svg = await readArtboardSvg(page);
  expect(svg.toLowerCase()).toContain("#ff00aa");
  expect(svg.toLowerCase()).not.toContain('fill="#111111"');

  await page.getByRole("tab", { name: "Construct" }).click();
  await expect(revision).not.toHaveText("Revision pending");
  await expect(revision).toContainText("Revision ");

  const revisionAfterConstruct = (await revision.textContent()) ?? "";
  await page.getByRole("tab", { name: "Inspect" }).click();
  await expect(revision).toHaveText(revisionAfterConstruct);
});

test("stale render cannot roll back revision", async ({ page }) => {
  let releaseDelayedArtifact: (() => void) | undefined;
  let stallNextArtifact = false;

  await page.route("**/api/v1/artifacts/**", async (route) => {
    if (stallNextArtifact) {
      stallNextArtifact = false;
      await new Promise<void>((resolve) => {
        releaseDelayedArtifact = resolve;
      });
    }
    await route.continue();
  });

  await page.goto("/design/kage-mark/default");
  const ink = page.getByLabel("ink");
  const revision = page.getByTestId("design-revision");

  stallNextArtifact = true;
  await ink.fill("#224466");
  await page.waitForTimeout(400);
  await ink.fill("#ff00aa");
  const activeRevision = await waitForStableRevision(page);
  releaseDelayedArtifact?.();

  await expect(revision).toContainText(activeRevision);
  const svg = await readArtboardSvg(page);
  expect(svg.toLowerCase()).toContain("#ff00aa");
  expect(svg.toLowerCase()).not.toContain("#224466");
});

test("compare preference survives reload via service", async ({ page }) => {
  await page.goto(
    "/compare?left=kage-mark/default&right=kage-mark/presentation",
  );
  await page.getByRole("tab", { name: "Overlay" }).click();
  await page.getByRole("button", { name: "Record preference" }).click();
  const status = page.getByRole("status");
  await expect(status).toContainText("kage-mark/default");

  await page.reload();
  await page.getByRole("tab", { name: "Overlay" }).click();
  await expect(status).toContainText("kage-mark/default");
});