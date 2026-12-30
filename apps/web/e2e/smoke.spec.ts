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
  if ((page.viewportSize()?.width ?? 1280) > 820) {
    await expect(
      page.getByRole("navigation", { name: "Primary" }),
    ).toBeVisible();
  } else {
    await expect(
      page.getByRole("button", { name: "Open navigation menu" }),
    ).toBeVisible();
  }
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /Watch .* actually make sense\./i,
    }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Start Now" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open Visualizer" }),
  ).toBeVisible();
  await expect(page.getByText("API & Database Connectivity")).toHaveCount(0);

  // Interactive Pokédex schematic switcher switches decks cleanly.
  await page.getByRole("tab", { name: "Pipeline" }).click();
  await expect(
    page
      .getByRole("img", { name: /Five stage CPU pipeline schematic/i })
      .first(),
  ).toBeVisible();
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
