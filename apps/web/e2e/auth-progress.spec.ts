import { expect, test } from "@playwright/test";

test("redirects unauthenticated visitors from protected routes and completes full auth/progress/isolation flow", async ({
  page,
  context,
}, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const unique = `${Date.now()}-${testInfo.project.name}`;
  const email = `e2e-${unique}@example.edu`;
  const password = "correct horse battery staple";

  // 1. Protected route redirects to /login with safe next param.
  await page.goto("/progress");
  await expect(page).toHaveURL(/\/login\?next=(\/|%2F)progress/);
  await expect(
    page.getByRole("heading", { level: 1, name: /Sign in to KIKIZA/i }),
  ).toBeVisible();

  // 2. Register a student account (always via same-origin proxy).
  await page.getByRole("link", { name: /Create a student account/i }).click();
  await expect(page).toHaveURL(/\/register\?next=%2Fprogress/);
  await page.getByLabel("Display name").fill("Ada Tester");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/progress/);
  await expect(
    page.getByRole("heading", { level: 1, name: /Ada Tester/i }),
  ).toBeVisible();

  // 3. Verify cookie is HttpOnly (absent from document.cookie) & no tokens in localStorage.
  const docCookie = await page.evaluate(() => document.cookie);
  expect(docCookie).not.toContain("kikiza_session");
  const storageKeys = await page.evaluate(() =>
    Object.keys(window.localStorage),
  );
  expect(storageKeys.join(",")).not.toMatch(/token|csrf|session|auth/i);

  const cookies = await context.cookies();
  const sessionCookie = cookies.find((c) => c.name === "kikiza_session");
  expect(sessionCookie?.httpOnly).toBe(true);
  expect(sessionCookie?.sameSite).toBe("Lax");

  // 4. Open Binary Search lesson, submit a graded practice check, mark topic complete.
  await page.goto("/learn/topics/binary-search");
  await expect(
    page.getByRole("button", { name: "Mark complete", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: /Practice/i }).click();
  await page.getByRole("button", { name: /Set high = mid - 1/i }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Correct.",
  );
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Saved to history",
  );
  await page
    .getByRole("button", { name: "Mark complete", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Completed (saved)" }),
  ).toBeVisible();

  // 5. Verify persistence across /progress reload (1 completed of approved demo topics).
  await page.goto("/progress");
  await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
  await expect(page.getByText("100%")).toBeVisible();
  await expect(page.getByText("completed", { exact: true })).toBeVisible();

  // 6. Sign out and verify /progress redirects back to /login.
  const mobileMenuBtn = page.getByRole("button", {
    name: "Open navigation menu",
  });
  if (await mobileMenuBtn.isVisible()) {
    await mobileMenuBtn.click();
  }
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/progress");
  await expect(page).toHaveURL(/\/login\?next=(\/|%2F)progress/);

  // 7. Open-redirect sanity check via ?next=//evil.example -> /progress after login.
  await page.goto("/login?next=//evil.example", { waitUntil: "networkidle" });
  const loginEmail = page.getByLabel("Email address");
  const loginPassword = page.getByLabel("Password");
  await expect(async () => {
    await loginEmail.fill(email);
    await loginPassword.fill(password);
    await expect(loginEmail).toHaveValue(email, { timeout: 500 });
    await expect(loginPassword).toHaveValue(password, { timeout: 500 });
  }).toPass();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/progress/);

  // Chromium logs unauthenticated GET /api/v1/auth/me 401 checks as console errors.
  const unexpectedConsoleErrors = consoleErrors.filter(
    (msg) => !msg.includes("status of 401 (Unauthorized)"),
  );
  expect(unexpectedConsoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
