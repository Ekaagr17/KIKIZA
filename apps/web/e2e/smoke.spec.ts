import { expect, test } from "@playwright/test";

test("renders asymmetric unslopped landing shell with live trace preview", async ({
  page,
}) => {
  await page.route("**/api/v1/health", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: "ok",
        service: "kikiza-api",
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
    page.getByRole("heading", {
      level: 1,
      name: /Stop memorizing code\. Watch it run/i,
    }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Start Now" })).toBeVisible();
  await expect(page.getByText("API & Database Connectivity")).toHaveCount(0);

  // Interactive miniature trace preview advances on Step click.
  await page.getByRole("button", { name: "Step", exact: true }).click();
  await expect(page.getByText(/match found/i)).toBeVisible();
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
