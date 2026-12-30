import { expect, test } from "@playwright/test";

test("navigates Semesters 1-8, subject prerequisites, nested subtopics, archetype tabs, and completion indicators", async ({
  page,
}, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // 1. All 8 semesters + jump bar + subject kind badges render cleanly.
  await page.goto("/learn");
  await expect(
    page.getByRole("navigation", { name: "Jump to semester" }),
  ).toBeVisible();
  for (let sem = 1; sem <= 8; sem += 1) {
    await expect(page.locator(`#semester-${sem}`)).toBeVisible();
  }
  const semList = page.locator(".semester-list");
  await expect(semList.locator("a.subject-card-link").first()).toBeVisible();

  // 2. Check Required subject prerequisite distinction on DEMO-102L -> DEMO-101.
  await page
    .getByRole("link", { name: /Synthetic Lab Slot \(Demo\)/i })
    .click();
  await expect(page).toHaveURL(/\/learn\/subjects\/cs-foundations-lab-demo/);
  await expect(
    page.getByRole("heading", { name: "Subject prerequisites" }),
  ).toBeVisible();
  await expect(page.getByText("Required", { exact: true })).toBeVisible();
  await page
    .getByRole("link", { name: /DEMO-101 CS Foundations \(Demo\)/i })
    .click();
  await expect(page).toHaveURL(/\/learn\/subjects\/cs-foundations-demo/);

  // 3. Check Recommended prerequisite distinction on DEMO-301 -> DEMO-201.
  await page.goto("/learn/subjects/demo-slot-sem-3-core");
  await expect(page.getByText("Recommended", { exact: true })).toBeVisible();

  // 4. Nested subtopic navigation from Subject overview -> Subtopic -> Parent Topic.
  await page.goto("/learn/subjects/cs-foundations-demo");
  await expect(page.getByText("Algorithm & Code").first()).toBeVisible();
  await page
    .getByRole("link", { name: /Midpoint & Overflow-Safe Bounds/i })
    .click();
  await expect(page).toHaveURL(
    /\/learn\/topics\/binary-search-midpoint-bounds/,
  );
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /Midpoint & Overflow-Safe Bounds/i,
    }),
  ).toBeVisible();
  // math_derivation must NOT show KIKIZA LIVE tab.
  await expect(page.getByRole("tab", { name: /KIKIZA LIVE/i })).toHaveCount(0);

  // Navigate back to parent Binary Search topic via breadcrumb / link.
  await page.getByRole("link", { name: /← Binary Search/i }).click();
  await expect(page).toHaveURL(/\/learn\/topics\/binary-search/);
  await expect(page.getByRole("tab", { name: /Visualize/i })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  // algorithm_code shows KIKIZA LIVE workbench tab + Revise tab.
  await page.getByRole("tab", { name: /KIKIZA LIVE/i }).click();
  await expect(page.getByTestId("kikiza-live-workbench")).toBeVisible();
  await expect(
    page.getByTestId("kikiza-live-workbench").getByTestId("code-editor"),
  ).toBeVisible();
  await page.getByRole("tab", { name: /Revise/i }).click();
  await expect(page.getByText("Binary Search checklist")).toBeVisible();

  // 5. Register student, complete Binary Search, and verify persistent indicators in /learn and subject view.
  const unique = `${Date.now()}-${testInfo.project.name}`;
  await page.goto("/register?next=/learn/topics/binary-search", {
    waitUntil: "networkidle",
  });
  await expect(async () => {
    await page.getByLabel("Display name").fill("Curriculum Tester");
    await page
      .getByLabel("Email address")
      .fill(`e2e-2c2-${unique}@example.edu`);
    await page.getByLabel("Password").fill("curriculum passphrase test!");
    await expect(page.getByLabel("Display name")).toHaveValue(
      "Curriculum Tester",
      { timeout: 500 },
    );
  }).toPass();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/learn\/topics\/binary-search/);
  await page
    .getByRole("button", { name: "Mark complete", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Completed (saved)" }),
  ).toBeVisible();

  await page.goto("/learn/subjects/cs-foundations-demo");
  await expect(page.getByText("1 / 2").first()).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: /1 of 2 completed/i }).first(),
  ).toBeVisible();

  await page.goto("/learn");
  await expect(page.getByText(/^1 \/ \d+$/).first()).toBeVisible();
  await expect(
    page.getByLabel(/^1 of \d+ topics? completed$/).first(),
  ).toBeVisible();

  // 6. Verify no horizontal overflow on desktop or mobile viewport.
  const overflowX = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(overflowX).toBe(false);

  const unexpectedConsoleErrors = consoleErrors.filter(
    (msg) => !msg.includes("status of 401 (Unauthorized)"),
  );
  expect(unexpectedConsoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
