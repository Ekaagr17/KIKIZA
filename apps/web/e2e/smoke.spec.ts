import { expect, test } from "@playwright/test";

test("renders PRAXIS editorial shell with accessible landmarks and status panel", async ({
  page,
}) => {
  await page.route("**/api/v1/health", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: "ok",
        service: "praxis-api",
        version: "0.1.0",
        environment: "test",
        database: { status: "connected" },
      }),
    });
  });

  await page.goto("/");

  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: /Understand the machine/i }),
  ).toBeVisible();
  await expect(page.getByText("praxis-api · v0.1.0 (ok)")).toBeVisible();
  await expect(page.getByText("connected")).toBeVisible();
  await expect(page.getByRole("button", { name: "Recheck" })).toBeVisible();
});

test("displays clear error state when API is unreachable", async ({ page }) => {
  await page.route("**/api/v1/health", async (route) => {
    await route.abort("connectionrefused");
  });

  await page.goto("/");

  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "API unreachable",
  );
});
