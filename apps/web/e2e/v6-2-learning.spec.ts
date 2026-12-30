import { expect, test } from "@playwright/test";

test("verifies v6.2 Mermaid SVG, zoom, fallbacks, KaTeX math, multi-select, numerical tolerance, and persistence", async ({
  page,
}, testInfo) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // 1. Register a clean test student so attempts & completion persist to PostgreSQL 18.
  const unique = `${Date.now()}-${testInfo.project.name}`;
  await page.goto("/register?next=/learn/topics/v62-interactive-lab", {
    waitUntil: "networkidle",
  });
  const nameInput = page.getByLabel("Display name");
  const emailInput = page.getByLabel("Email address");
  const passwordInput = page.getByLabel("Password");
  await expect(async () => {
    await nameInput.fill("V62 Browser Student");
    await emailInput.fill(`v62-${unique}@example.edu`);
    await passwordInput.fill("v62 browser passphrase!");
    await expect(nameInput).toHaveValue("V62 Browser Student", {
      timeout: 500,
    });
  }).toPass({ timeout: 10_000 });
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/learn\/topics\/v62-interactive-lab/);

  // 2. Verify KaTeX inline & display math render cleanly with accessible MathML.
  await expect(page.locator(".katex").first()).toBeVisible();
  await expect(page.locator(".katex-mathml").first()).toBeAttached();
  await expect(page.locator(".math-display").first()).toBeVisible();

  // 3. Verify Mermaid SVG renders safely, zoom/reset controls work, malformed & blocked fallbacks work.
  await page.getByRole("tab", { name: /Visualize/i }).click();
  const diagrams = page.locator('[data-testid="mermaid-diagram"]');
  await expect(diagrams).toHaveCount(3);

  // Valid flowchart renders actual sanitized <svg>
  const validCard = diagrams.nth(0);
  await expect(validCard.locator("svg").first()).toBeVisible({
    timeout: 15_000,
  });
  await validCard.getByRole("button", { name: "Zoom in diagram" }).click();
  await expect(validCard.getByText("120%")).toBeVisible();
  await validCard.getByRole("button", { name: "Zoom out diagram" }).click();
  await expect(validCard.getByText("100%")).toBeVisible();
  await validCard.getByRole("button", { name: "Zoom in diagram" }).click();
  await validCard.getByRole("button", { name: "Reset" }).click();
  await expect(validCard.getByText("100%")).toBeVisible();

  // Malformed diagram displays readable fallback + auto-opened source (no crash)
  const malformedCard = diagrams.nth(1);
  await expect(malformedCard.getByText(/Fallback view:/i)).toBeVisible({
    timeout: 10_000,
  });
  await expect(malformedCard.locator("pre code")).toBeVisible();

  // Blocked active source (<script>) rejected with zero script elements injected
  const blockedCard = diagrams.nth(2);
  await expect(
    blockedCard.getByText(/disallowed active content/i),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="mermaid-diagram"] script'),
  ).toHaveCount(0);

  // 4. Verify Multi-select checkboxes & Numerical tolerance grading in TopicWorkspace.
  await page.getByRole("tab", { name: /Practice/i }).click();

  // Multi-select: button disabled when 0 selected
  const submitMulti = page.getByRole("button", {
    name: /Submit selected \(0\)/i,
  });
  await expect(submitMulti).toBeDisabled();

  // Partial selection -> Not quite.
  await page.getByRole("checkbox", { name: /Merge Sort/i }).check();
  await page.getByRole("button", { name: /Submit selected \(1\)/i }).click();
  await expect(page.getByText(/Not quite\./i).first()).toBeVisible();

  // Exact selection (Merge Sort + Heap Sort) -> Correct. + Saved to history
  await page.getByRole("checkbox", { name: /Heap Sort/i }).check();
  await page.getByRole("button", { name: /Submit selected \(2\)/i }).click();
  await expect(page.getByText(/Correct\./i).first()).toBeVisible();
  await expect(page.getByText(/Saved to history/i).first()).toBeVisible();

  // Numerical input: empty button disabled; negative decimal within tolerance -> Correct.
  const numInput = page.getByLabel(/Numerical answer for question 2/i);
  const checkNum = page.getByRole("button", { name: "Check answer" });
  await expect(checkNum).toBeDisabled();
  await numInput.fill("-3.745");
  await checkNum.click();
  await expect(page.getByText(/-2\.5 \* 1\.5 = -3\.75/i)).toBeVisible();

  // Out-of-tolerance negative input -> Not quite.
  await numInput.fill("-4.20");
  await checkNum.click();
  await expect(page.getByText(/Not quite\./i).first()).toBeVisible();

  // 5. Complete lesson and verify persistence after full page reload.
  await page
    .getByRole("button", { name: "Mark complete", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Completed (saved)" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Completed (saved)" }),
  ).toBeVisible();

  // 6. Verify PracticeHub renders multi-select & numerical controls consistently.
  await page.goto("/practice");
  await page
    .getByTestId("practice-subject-grid")
    .getByRole("button", { name: /V62-LAB/i })
    .click();
  await expect(
    page.getByRole("checkbox", { name: /Merge Sort/i }),
  ).toBeVisible();
  await expect(page.getByLabel(/Numerical answer for v62-num/i)).toBeVisible();

  expect(pageErrors).toEqual([]);
});
