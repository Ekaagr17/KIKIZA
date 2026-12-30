import { expect, test } from "@playwright/test";

test("walks Semester 1 demo lesson and interacts with Binary Search visualizer", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/learn");
  await expect(
    page.getByRole("heading", { level: 1, name: /^Semesters$/i }),
  ).toBeVisible();

  await page.getByRole("link", { name: /CS Foundations \(Demo\)/i }).click();
  await expect(page).toHaveURL(/\/learn\/subjects\/cs-foundations-demo/);
  await expect(page.getByText("Searching & Iteration")).toBeVisible();

  await page.getByRole("link", { name: /Searching & Iteration/i }).click();
  await expect(page).toHaveURL(/\/units\/\d+/);
  await page
    .getByRole("link", { name: /Binary Search/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/learn\/topics\/binary-search/);

  // Visualizer is the centrepiece and opens by default on Binary Search.
  await expect(page.getByRole("tab", { name: /Visualize/i })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const headline = page.locator(".viz-headline");
  await expect(headline).toContainText(/Initialize window \[0, 9\]/i);

  // Edit array and target, then apply and step through!
  await page.getByLabel(/Sorted array/i).fill("2, 5, 8, 12, 16, 23, 38");
  await page.getByLabel(/Target/i).fill("23");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(headline).toContainText(/Initialize window \[0, 6\]/i);

  // Step forward to compare mid=3 (12) against target 23
  await page.getByRole("button", { name: "Step Forward" }).click();
  await expect(headline).toContainText(
    /Compare arr\[3\] \(12\) with target \(23\)/i,
  );

  // Step forward to discard left half
  await page.getByRole("button", { name: "Step Forward" }).click();
  await expect(headline).toContainText(/Discard left half \[0\.\.3\]/i);

  // Step forward to compare mid=5 (23) and find it
  await page.getByRole("button", { name: "Step Forward" }).click();
  await expect(headline).toContainText(
    /Compare arr\[5\] \(23\) with target \(23\)/i,
  );
  await page.getByRole("button", { name: "Step Forward" }).click();
  await expect(headline).toContainText(/Target found at index 5/i);

  // Switch to Experiment tab and verify predict-before-step feedback
  await page.getByRole("tab", { name: /Experiment/i }).click();
  await page.getByRole("button", { name: "Search left half" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Prediction matched.",
  );
  await expect(
    page.getByText("Worst-Case Comparisons: Linear vs. Binary"),
  ).toBeVisible();

  // Switch to Practice tab and answer a formative check
  await page.getByRole("tab", { name: /Practice/i }).click();
  await page.getByRole("button", { name: /Set high = mid - 1/i }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Correct.",
  );

  // Toggle browser-local demo completion explicitly
  const completeBtn = page.getByRole("button", {
    name: /Mark complete \(local\)/i,
  });
  await completeBtn.click();
  await expect(
    page.getByRole("button", { name: /Marked complete locally/i }),
  ).toBeVisible();

  // Verify no horizontal overflow even on mobile viewport
  const overflowBinary = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(overflowBinary).toBe(false);

  // Navigate to prerequisite topic (Linear Search) and check clean render + overflow
  await page.getByRole("link", { name: /Linear Search/i }).click();
  await expect(page).toHaveURL(/\/learn\/topics\/linear-search/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Linear Search" }),
  ).toBeVisible();
  const overflowLinear = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(overflowLinear).toBe(false);

  // Signed-out AuthProvider probe (GET /api/v1/auth/me -> 401) is expected in demo mode.
  const unexpectedConsoleErrors = consoleErrors.filter(
    (msg) => !msg.includes("status of 401 (Unauthorized)"),
  );
  expect(unexpectedConsoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
