import { expect, test, type Locator, type Page } from "@playwright/test";

const PASSWORD = "correct horse battery staple";
const MOBILE_VIEWPORT = { width: 390, height: 844 };

const MOBILE_CHECK_ROUTES: ReadonlyArray<{
  path: string;
  readyHeading: RegExp;
  readyText?: RegExp;
}> = [
  {
    path: "/dashboard",
    readyHeading: /dashboard/i,
    readyText: /Active Challenges/i,
  },
  {
    path: "/assessments",
    readyHeading: /Timed Assessments/i,
    readyText: /Available Assessments/i,
  },
  {
    path: "/practice",
    readyHeading: /^Practice$/i,
    readyText: /By Semester/i,
  },
  {
    path: "/revision",
    readyHeading: /Revision Queue/i,
    readyText: /Due Queue/i,
  },
  {
    path: "/admin",
    readyHeading: /Access Denied/i,
    readyText: /RBAC Enforced/i,
  },
];

async function registerStudent(
  page: Page,
  {
    displayName,
    email,
    nextPath = "/dashboard",
  }: { displayName: string; email: string; nextPath?: string },
): Promise<void> {
  await page.goto(`/register?next=${encodeURIComponent(nextPath)}`, {
    waitUntil: "networkidle",
  });
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /Create your KIKIZA account/i,
    }),
  ).toBeVisible();
  const nameInput = page.getByLabel("Display name");
  const emailInput = page.getByLabel("Email address");
  const passwordInput = page.getByLabel("Password");
  await expect(async () => {
    await nameInput.fill(displayName);
    await emailInput.fill(email);
    await passwordInput.fill(PASSWORD);
    await expect(nameInput).toHaveValue(displayName, { timeout: 500 });
    await expect(emailInput).toHaveValue(email, { timeout: 500 });
  }).toPass();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(new RegExp(`${nextPath.replace("/", "\\/")}(\\?|$)`));
}

async function assertNoBadNumbers(
  locator: Locator,
  label: string,
): Promise<void> {
  const text = (await locator.innerText()).trim();
  expect(text, `${label} should render content`).not.toBe("");
  expect(text, `${label} must not contain NaN`).not.toMatch(/\bNaN\b/);
  expect(text, `${label} must not contain undefined`).not.toMatch(
    /\bundefined\b/,
  );
}

async function assertNoHorizontalOverflow(
  page: Page,
  routePath: string,
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${routePath} at ${metrics.innerWidth}px (scrollWidth=${metrics.scrollWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

function isExpectedUnauthorizedError(msg: string): boolean {
  return msg.includes("status of 401 (Unauthorized)");
}

function isExpectedNotFoundError(msg: string): boolean {
  return msg.includes("status of 404 (Not Found)");
}

test("completes Cycle 2/3 E2E flows, cross-student isolation, fail-closed checks, admin RBAC, and mobile overflow checks", async ({
  browser,
}, testInfo) => {
  test.setTimeout(120_000);

  const rand = Math.random().toString(36).slice(2, 8);
  const unique = `${Date.now()}-${testInfo.project.name}-${rand}`;
  const aliceEmail = `alice-c2-${unique}@example.com`;
  const aliceName = `Alice C2 ${rand}`;
  const bobEmail = `bob-c2-${unique}@example.com`;
  const bobName = `Bob C2 ${rand}`;

  const aliceContext = await browser.newContext();
  const bobContext = await browser.newContext();

  const alicePage = await aliceContext.newPage();
  const bobPage = await bobContext.newPage();

  const aliceConsoleErrors: string[] = [];
  const alicePageErrors: string[] = [];
  alicePage.on("console", (msg) => {
    if (msg.type() === "error") aliceConsoleErrors.push(msg.text());
  });
  alicePage.on("pageerror", (err) => alicePageErrors.push(err.message));

  const bobConsoleErrors: string[] = [];
  const bobPageErrors: string[] = [];
  let allowBob404 = false;
  let bobUnexpected404s = 0;
  bobPage.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (isExpectedNotFoundError(text)) {
        if (!allowBob404) bobUnexpected404s += 1;
        return;
      }
      bobConsoleErrors.push(text);
    }
  });
  bobPage.on("pageerror", (err) => bobPageErrors.push(err.message));

  try {
    // 1. Register two distinct student accounts against the real backend stack.
    await registerStudent(alicePage, {
      displayName: aliceName,
      email: aliceEmail,
      nextPath: "/dashboard",
    });
    await registerStudent(bobPage, {
      displayName: bobName,
      email: bobEmail,
      nextPath: "/dashboard",
    });

    // Verify cookie & storage hygiene for Alice (never store tokens in localStorage).
    const storageKeys = await alicePage.evaluate(() =>
      Object.keys(window.localStorage),
    );
    expect(storageKeys.join(",")).not.toMatch(/token|csrf|session|auth/i);
    const aliceCookies = await aliceContext.cookies();
    const aliceSessionCookie = aliceCookies.find(
      (c) => c.name === "kikiza_session",
    );
    expect(aliceSessionCookie?.httpOnly).toBe(true);

    // 2. Dashboard & Gamification: real metrics, zero NaN/undefined, opt-in toggle persists.
    await expect(
      alicePage.getByRole("heading", {
        level: 1,
        name: new RegExp(`${aliceName}.*dashboard`, "i"),
      }),
    ).toBeVisible();
    await expect(
      alicePage.getByRole("heading", { name: "Active Challenges" }),
    ).toBeVisible();
    await expect(
      alicePage.getByRole("heading", { name: "Achievements" }),
    ).toBeVisible();
    await expect(
      alicePage.getByRole("heading", { name: "Leaderboard" }),
    ).toBeVisible();
    await expect(alicePage.getByText(/^Level \d+$/)).toBeVisible();
    await expect(
      alicePage.getByText("Current Streak", { exact: true }),
    ).toBeVisible();
    await assertNoBadNumbers(alicePage.getByRole("main"), "/dashboard");

    const optInSwitch = alicePage.getByRole("switch", {
      name: /leaderboard/i,
    });
    await expect(optInSwitch).toHaveAttribute("aria-checked", "false");
    await optInSwitch.click();
    await expect(optInSwitch).toHaveAttribute("aria-checked", "true");

    await alicePage.reload();
    await expect(
      alicePage.getByRole("switch", { name: /leaderboard/i }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(alicePage.getByText("Listed on leaderboard")).toBeVisible();
    await assertNoBadNumbers(
      alicePage.getByRole("main"),
      "/dashboard (after reload)",
    );

    // 3. Practice Hub & Mistake Bank: pick Sem 1 subject, filter difficulty, record wrong answer, check Mistake Bank & History.
    await alicePage.goto("/practice");
    const firstSubjectCard = alicePage
      .getByTestId("practice-subject-grid")
      .locator("button")
      .first();
    await expect(firstSubjectCard).toBeVisible();
    await firstSubjectCard.click();

    const difficultyGroup = alicePage.getByRole("radiogroup", {
      name: "Filter by difficulty",
    });
    const easyChip = difficultyGroup.getByRole("radio", {
      name: "Easy",
      exact: true,
    });
    await easyChip.click();
    await expect(easyChip).toHaveAttribute("aria-checked", "true");

    const bankPanel = alicePage.locator("#panel-bank");
    const firstQuestionCard = bankPanel.locator("article").first();
    await expect(firstQuestionCard).toBeVisible();

    const optionButtons = firstQuestionCard
      .getByRole("group")
      .locator("button");
    await optionButtons.first().click();
    const feedbackBox = firstQuestionCard.getByRole("status");
    await expect(feedbackBox).toBeVisible();

    const firstFeedbackText = await feedbackBox.innerText();
    if (!/Not quite\./i.test(firstFeedbackText)) {
      // Mistake Bank tracks each question's most recent attempt; submit a different option to ensure an incorrect latest attempt.
      await optionButtons.nth(1).click();
      await expect(feedbackBox).toContainText(/Not quite\./i);
    }
    await expect(feedbackBox).toContainText(/Saved to account/i);

    const mistakesTab = alicePage.getByRole("tab", { name: /Mistake Bank/i });
    await mistakesTab.click();
    const mistakesPanel = alicePage.locator("#panel-mistakes");
    await expect(
      mistakesPanel.getByText(/wrong attempt/i).first(),
    ).toBeVisible();
    await assertNoBadNumbers(mistakesPanel, "/practice Mistake Bank");

    const historyTab = alicePage.getByRole("tab", { name: /Attempt History/i });
    await historyTab.click();
    const historyPanel = alicePage.locator("#panel-history");
    await expect(historyPanel.locator("table tbody tr").first()).toBeVisible();
    await expect(
      historyPanel.getByRole("cell", { name: "incorrect" }).first(),
    ).toBeVisible();
    await assertNoBadNumbers(historyPanel, "/practice Attempt History");

    // 4. Assessments: start seeded binary-search-quiz-demo, answer, submit via dialog, verify isolation.
    await alicePage.goto("/assessments");
    await expect(
      alicePage.getByRole("heading", { level: 1, name: /Timed Assessments/i }),
    ).toBeVisible();
    await alicePage
      .locator('a[href="/assessments/binary-search-quiz-demo"]')
      .first()
      .click();
    await expect(alicePage).toHaveURL(
      /\/assessments\/binary-search-quiz-demo$/,
    );

    await alicePage
      .getByRole("button", { name: "Start Timed Session" })
      .click();
    await expect(alicePage).toHaveURL(/\/assessments\/sessions\/[0-9a-f-]+/i);
    const aliceSessionUrl = alicePage.url();

    const firstRadio = alicePage
      .getByRole("radiogroup")
      .getByRole("radio")
      .first();
    await expect(firstRadio).toBeVisible();
    await firstRadio.click();
    await expect(firstRadio).toHaveAttribute("aria-checked", "true");

    await alicePage.getByRole("button", { name: "Submit Assessment" }).click();
    const confirmDialog = alicePage.getByRole("dialog");
    await expect(confirmDialog).toBeVisible();
    await confirmDialog
      .getByRole("button", { name: "Confirm & Submit" })
      .click();

    await expect(
      alicePage.getByRole("heading", { name: "Question-by-Question Review" }),
    ).toBeVisible();
    await expect(alicePage.getByText(/%/).first()).toBeVisible();
    await expect(alicePage.getByText("Explanation").first()).toBeVisible();
    await assertNoBadNumbers(
      alicePage.getByRole("main"),
      "/assessments/sessions/[id] results",
    );

    // Cross-student isolation: Bob must receive 404 / Not Found on Alice's session URL.
    allowBob404 = true;
    await bobPage.goto(aliceSessionUrl);
    await expect(bobPage.getByText("HTTP 404")).toBeVisible();
    await expect(
      bobPage.getByRole("heading", {
        level: 1,
        name: /Assessment session not found/i,
      }),
    ).toBeVisible();
    await expect(
      bobPage.getByText(/belongs to another account/i),
    ).toBeVisible();
    await expect(
      bobPage.getByRole("heading", { name: "Question-by-Question Review" }),
    ).toHaveCount(0);
    allowBob404 = false;

    // 5. Revision (SM-2): Alice creates a personal card, reviews due card with quality 4, checks History & isolation.
    const aliceCardFront = `Alice private BS invariant ${unique}`;
    const aliceCardBack = `Keep low <= high so the search interval shrinks strictly (${unique}).`;

    await alicePage.goto("/revision");
    await expect(
      alicePage.getByRole("heading", { level: 1, name: /Revision Queue/i }),
    ).toBeVisible();

    await alicePage
      .getByRole("button", { name: "Create Personal Card" })
      .first()
      .click();
    const createDialog = alicePage.getByRole("dialog", {
      name: /Create Personal Card/i,
    });
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel("Topic Slug").fill("binary-search");
    await createDialog.getByLabel("Difficulty").selectOption("foundational");
    await createDialog.getByLabel("Front Prompt").fill(aliceCardFront);
    await createDialog.getByLabel("Back Answer").fill(aliceCardBack);
    await createDialog
      .getByRole("button", { name: "Save Personal Card" })
      .click();

    await expect(
      alicePage.getByText(/Created personal card for/i),
    ).toBeVisible();

    // Confirm Alice's personal card is in All Cards -> Personal.
    await alicePage.getByRole("tab", { name: /All Cards/i }).click();
    await alicePage.getByRole("button", { name: /Personal \(1\)/i }).click();
    await expect(alicePage.getByText(aliceCardFront)).toBeVisible();

    // Return to Due Queue, reveal answer, rate quality 4, confirm Review History logs it.
    await alicePage.getByRole("tab", { name: /Due Queue/i }).click();
    const showAnswerBtn = alicePage.getByRole("button", {
      name: "Show Answer",
      exact: true,
    });
    await expect(showAnswerBtn).toBeVisible();
    await showAnswerBtn.click();

    await alicePage
      .getByRole("group", { name: /SM-2 recall quality rating/i })
      .getByRole("button", { name: /4\s*Good/i })
      .click();
    await expect(
      alicePage.getByText(/Review saved · Quality 4/i),
    ).toBeVisible();

    await alicePage.getByRole("tab", { name: /Review History/i }).click();
    await expect(alicePage.locator("table tbody tr").first()).toBeVisible();
    await expect(alicePage.getByText(/4 Good/i).first()).toBeVisible();
    await assertNoBadNumbers(
      alicePage.getByRole("main"),
      "/revision Review History",
    );

    // Cross-student isolation: Bob must NOT see Alice's personal flashcard.
    await bobPage.goto("/revision");
    await expect(
      bobPage.getByRole("heading", { level: 1, name: /Revision Queue/i }),
    ).toBeVisible();
    await bobPage.getByRole("tab", { name: /All Cards/i }).click();
    await expect(bobPage.getByText(aliceCardFront)).toHaveCount(0);
    await bobPage.getByRole("button", { name: /Personal \(0\)/i }).click();
    await expect(
      bobPage.getByText(/You have not created any personal cards yet\./i),
    ).toBeVisible();

    // 6. Topic AI Tutor & Coding Exercise Fail-Closed on /learn/topics/binary-search.
    await alicePage.goto("/learn/topics/binary-search");
    const tutorSection = alicePage.getByRole("region", {
      name: "Contextual AI tutor",
    });
    await expect(
      tutorSection.getByText("Offline Grounded Tutor · No Live LLM"),
    ).toBeVisible();

    const tutorInput = tutorSection.getByLabel(/Ask about Binary Search/i);
    await tutorInput.fill(
      "Why must the input array be sorted for binary search midpoint updates?",
    );
    await tutorSection.getByRole("button", { name: "Ask Tutor" }).click();
    await expect(
      tutorSection
        .getByText(/^(offline_grounded|offline_fallback|live_llm)$/)
        .first(),
    ).toBeVisible();
    await expect(
      tutorSection.getByText("grounded", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      tutorSection.getByText(/Citations \(\d+\)/i).first(),
    ).toBeVisible();

    await tutorInput.fill(
      "What is the best baking temperature for chocolate sourdough croissants?",
    );
    await tutorSection.getByRole("button", { name: "Ask Tutor" }).click();
    await expect(
      tutorSection.getByText("refused · missing context").first(),
    ).toBeVisible();
    await expect(
      tutorSection
        .getByText("Insufficient approved curriculum context")
        .first(),
    ).toBeVisible();
    await expect(
      tutorSection
        .getByText(
          /I do not have verified curriculum content covering that question\./i,
        )
        .first(),
    ).toBeVisible();

    await alicePage.getByRole("tab", { name: /KIKIZA LIVE/i }).click();
    await expect(alicePage.getByTestId("kikiza-live-workbench")).toBeVisible();

    const exercisePanel = alicePage.getByTestId("coding-exercise-panel");
    await expect(exercisePanel).toBeVisible();
    await expect(
      exercisePanel.getByRole("heading", { name: "Visible Sample Tests" }),
    ).toBeVisible();
    await expect(exercisePanel.locator("table tbody tr").first()).toBeVisible();
    await expect(
      exercisePanel.getByText(/\d+ Hidden Grading Tests?/i),
    ).toBeVisible();

    const exerciseText = await exercisePanel.innerText();
    expect(exerciseText).not.toMatch(/SECRET/i);
    expect(exerciseText).not.toContain("Hidden 1: boundary element");
    expect(exerciseText).not.toContain("Hidden 2: empty array");
    expect(exerciseText).not.toContain(
      "Check your loop condition: use low <= high",
    );

    const disabledBanner = alicePage.getByTestId("execution-disabled-banner");
    await expect(disabledBanner).toBeVisible();
    await expect(disabledBanner).toContainText(
      /Fail-Closed Safety Gate · Execution Disabled/i,
    );
    await expect(alicePage.getByTestId("coding-submit-button")).toBeDisabled();

    // 7. Admin RBAC Negative Test: student receives Access Denied with zero admin metrics/tables.
    await alicePage.goto("/admin");
    await expect(
      alicePage.getByText(/HTTP 403 · RBAC Enforced/i),
    ).toBeVisible();
    await expect(
      alicePage.getByRole("heading", {
        level: 1,
        name: /Access Denied — Administrator privileges required/i,
      }),
    ).toBeVisible();
    await expect(alicePage.getByText(aliceEmail)).toBeVisible();
    await expect(alicePage.locator("table")).toHaveCount(0);
    await expect(
      alicePage.getByRole("heading", { name: "System Overview" }),
    ).toHaveCount(0);
    await expect(
      alicePage.getByRole("tab", { name: /Curriculum Review Audit Log/i }),
    ).toHaveCount(0);

    // 8. Responsive Mobile Check at 390×844 confirming zero horizontal overflow.
    await alicePage.setViewportSize(MOBILE_VIEWPORT);
    for (const route of MOBILE_CHECK_ROUTES) {
      await alicePage.goto(route.path);
      await expect(
        alicePage.getByRole("heading", { level: 1, name: route.readyHeading }),
      ).toBeVisible();
      if (route.readyText) {
        await expect(
          alicePage.getByText(route.readyText).first(),
        ).toBeVisible();
      }
      await assertNoHorizontalOverflow(alicePage, route.path);
    }

    // Zero unexpected console errors / page errors across both contexts.
    const unexpectedAliceErrors = aliceConsoleErrors.filter(
      (msg) => !isExpectedUnauthorizedError(msg),
    );
    const unexpectedBobErrors = bobConsoleErrors.filter(
      (msg) => !isExpectedUnauthorizedError(msg),
    );
    expect(unexpectedAliceErrors, "Alice console errors").toEqual([]);
    expect(alicePageErrors, "Alice page errors").toEqual([]);
    expect(unexpectedBobErrors, "Bob console errors").toEqual([]);
    expect(bobUnexpected404s, "Bob unexpected 404 console errors").toBe(0);
    expect(bobPageErrors, "Bob page errors").toEqual([]);
  } finally {
    await aliceContext.close();
    await bobContext.close();
  }
});
