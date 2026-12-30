import { expect, test } from "@playwright/test";

const SAMPLE_TRACE_PAYLOAD = {
  trace_schema_version: 1,
  language: "python",
  status: "succeeded",
  truncated: false,
  truncation_reason: null,
  step_count: 5,
  error: null,
  steps: [
    {
      index: 0,
      event: "line",
      line: 1,
      depth: 1,
      frames: [{ name: "<module>", line: 1, locals: {} }],
      heap: {},
      stdout_delta: "",
    },
    {
      index: 1,
      event: "call",
      line: 2,
      depth: 2,
      frames: [
        {
          name: "<module>",
          line: 16,
          locals: {
            values: { kind: "ref", id: "obj_1" },
            alias: { kind: "ref", id: "obj_1" },
          },
        },
        {
          name: "binary_search",
          line: 2,
          locals: {
            nums: { kind: "ref", id: "obj_1" },
            target: { kind: "int", value: 37 },
            low: { kind: "int", value: 0 },
          },
        },
      ],
      heap: {
        obj_1: {
          kind: "list",
          length: 2,
          items: [
            { kind: "int", value: 4 },
            { kind: "ref", id: "obj_1" },
          ],
          truncated: false,
        },
      },
      stdout_delta: "",
    },
    {
      index: 2,
      event: "line",
      line: 5,
      depth: 2,
      frames: [
        {
          name: "<module>",
          line: 16,
          locals: { values: { kind: "ref", id: "obj_1" } },
        },
        {
          name: "binary_search",
          line: 5,
          locals: {
            nums: { kind: "ref", id: "obj_1" },
            target: { kind: "int", value: 37 },
            low: { kind: "int", value: 4 },
            mid: { kind: "int", value: 5 },
          },
        },
      ],
      heap: {
        obj_1: {
          kind: "list",
          length: 2,
          items: [
            { kind: "int", value: 4 },
            { kind: "ref", id: "obj_1" },
          ],
          truncated: false,
        },
      },
      stdout_delta: "",
    },
    {
      index: 3,
      event: "return",
      line: 7,
      depth: 2,
      frames: [
        {
          name: "<module>",
          line: 16,
          locals: { values: { kind: "ref", id: "obj_1" } },
        },
        {
          name: "binary_search",
          line: 7,
          locals: { mid: { kind: "int", value: 6 } },
        },
      ],
      heap: {},
      stdout_delta: "",
      return_value: { kind: "int", value: 6 },
    },
    {
      index: 4,
      event: "line",
      line: 17,
      depth: 1,
      frames: [
        {
          name: "<module>",
          line: 17,
          locals: {
            values: { kind: "ref", id: "obj_1" },
            alias: { kind: "ref", id: "obj_1" },
            idx: { kind: "int", value: 6 },
          },
        },
      ],
      heap: {
        obj_1: {
          kind: "list",
          length: 2,
          items: [
            { kind: "int", value: 4 },
            { kind: "int", value: 37 },
          ],
          truncated: false,
        },
      },
      stdout_delta: "6\n",
    },
  ],
};

test("KIKIZA LIVE mounts CodeMirror, replays trace over SSE with reconnect, sanitizes hostile output, and handles states", async ({
  page,
}, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const seenLastEventIds: string[] = [];
  let sseCalls = 0;
  let activeMode: "run" | "trace" = "trace";
  let nextScenario:
    | "normal"
    | "worker_unavailable"
    | "disabled_503"
    | "hostile"
    | "malformed_trace"
    | "cancel"
    | "auth_401" = "normal";

  // Mock authenticated session in-browser for deterministic SSE/debugger testing.
  await page.route("**/api/v1/auth/me", async (route) => {
    if (nextScenario === "auth_401") {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "unauthorized", message: "Session expired" },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          id: "00000000-0000-0000-0000-000000000001",
          email: "student@example.edu",
          display_name: "Trace Student",
          role: "student",
          created_at: "2026-12-24T00:00:00Z",
        },
        csrf_token: "test-csrf-token-only",
      }),
    });
  });

  await page.route("**/api/v1/me/progress/topics/*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        topic_slug: "binary-search",
        status: "not_started",
        attempt_count: 0,
        completed_at: null,
        updated_at: null,
      }),
    });
  });

  await page.route(
    "**/api/v1/execution/exercises/*/submissions",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], total: 0 }),
      });
    },
  );

  await page.route("**/api/v1/execution/jobs", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const reqBody = route.request().postDataJSON() as { mode: "run" | "trace" };
    activeMode = reqBody.mode;

    if (nextScenario === "disabled_503") {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          detail: "KIKIZA LIVE code execution is disabled in this environment.",
        }),
      });
      return;
    }
    if (nextScenario === "auth_401") {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "unauthorized", message: "Session expired" },
        }),
      });
      return;
    }
    if (nextScenario === "worker_unavailable") {
      await route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({
          job_id: "job-unavail-1",
          status: "worker_unavailable",
          events_url: "/api/v1/execution/jobs/job-unavail-1/events",
        }),
      });
      return;
    }

    sseCalls = 0;
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({
        job_id: `job-${nextScenario}`,
        status: "queued",
        events_url: `/api/v1/execution/jobs/job-${nextScenario}/events`,
      }),
    });
  });

  await page.route("**/api/v1/execution/jobs/*/events", async (route) => {
    sseCalls += 1;
    const lastId = route.request().headers()["last-event-id"] ?? "";
    if (lastId) seenLastEventIds.push(lastId);

    // Simulate one transient drop on normal trace to prove Last-Event-ID reconnect!
    if (nextScenario === "normal" && sseCalls === 1) {
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream; charset=utf-8",
        body: 'retry: 100\n\nid: 10\nevent: status\ndata: {"status":"running","has_trace":false}\n\n',
      });
      return;
    }

    if (nextScenario === "cancel") {
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream; charset=utf-8",
        body: 'id: 20\nevent: status\ndata: {"status":"running","has_trace":false}\n\n: keep-alive\n\n',
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "text/event-stream; charset=utf-8",
      body:
        'id: 11\nevent: trace_ready\ndata: {"status":"succeeded","has_trace":true}\n\n' +
        'id: 12\nevent: terminal\ndata: {"status":"succeeded","duration_ms":142,"has_trace":true}\n\n',
    });
  });

  await page.route("**/api/v1/execution/jobs/*/cancel", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "job-cancel",
        language: "python",
        mode: activeMode,
        status: "cancelled",
        stdout: "",
        stderr: "",
        stdout_truncated: false,
        stderr_truncated: false,
        error_summary: null,
        trace: null,
        duration_ms: 88,
        cancel_requested: true,
        created_at: "2026-12-24T00:00:00Z",
        finished_at: "2026-12-24T00:00:01Z",
      }),
    });
  });

  await page.route("**/api/v1/execution/jobs/*", async (route) => {
    if (route.request().url().endsWith("/events")) return route.fallback();
    if (route.request().url().endsWith("/cancel")) return route.fallback();

    let stdout = "6\n";
    let trace: unknown = activeMode === "trace" ? SAMPLE_TRACE_PAYLOAD : null;
    let status = "succeeded";

    if (route.request().url().includes("job-unavail-1")) {
      stdout = "";
      trace = null;
      status = "worker_unavailable";
    } else if (nextScenario === "hostile") {
      stdout =
        "\x1b[31mRED\x1b[0m\x1b]8;;https://evil.example\x07link\x1b]8;;\x07" +
        '\u202E<img src=x onerror="window.__xss=1"><svg onload="window.__xss=2"></svg>';
      trace = null;
    } else if (nextScenario === "malformed_trace") {
      stdout = "ok\n";
      trace = { trace_schema_version: 99, steps: [] };
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: `job-${nextScenario}`,
        language: "python",
        mode: activeMode,
        status,
        stdout,
        stderr: "",
        stdout_truncated: false,
        stderr_truncated: false,
        error_summary: null,
        trace,
        duration_ms: 142,
        cancel_requested: false,
        created_at: "2026-12-24T00:00:00Z",
        finished_at: "2026-12-24T00:00:01Z",
      }),
    });
  });

  // Open Binary Search -> switch to KIKIZA LIVE tab.
  await page.goto("/learn/topics/binary-search");
  await page.getByRole("tab", { name: /KIKIZA LIVE/i }).click();
  await expect(page.getByTestId("kikiza-live-workbench")).toBeVisible();
  await expect(page.locator(".cm-editor")).toBeVisible();
  await expect(page.locator(".cm-lineNumbers")).toBeVisible();

  // Switch to Server engine mode to exercise mocked remote SSE/error/sanitization paths.
  await page
    .getByRole("group", { name: "Execution engine" })
    .getByRole("button", { name: "Server", exact: true })
    .click();

  // 1. Trace mode + SSE reconnect (Last-Event-ID: 10) + debugger stepping!
  await page.getByRole("button", { name: "Trace", exact: true }).click();
  await expect(page.getByTestId("execution-status-pill")).toHaveText(
    "Succeeded",
  );
  expect(seenLastEventIds).toContain("10");
  await expect(page.getByTestId("live-stdout")).toHaveText("6");

  // Step into -> inspect Visual Memory Graph + switch to Split to inspect Tree Inspector badges!
  await page.getByRole("button", { name: "Step into" }).click();
  await expect(page.getByText("binary_search").first()).toBeVisible();
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await expect(page.getByText("cyclic", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Step →" }).click();
  await expect(page.getByText("changed").first()).toBeVisible();
  await page.getByRole("button", { name: "Step out" }).click();
  await expect(
    page.getByTestId("memory-canvas").getByText("alias", { exact: true }),
  ).toBeVisible();

  // Prediction check (matches default "6").
  await page.getByRole("tab", { name: /Predict vs Actual/i }).click();
  await expect(page.getByTestId("prediction-result")).toContainText(
    "Prediction matched.",
  );

  // Save workbench screenshot on Desktop & Mobile!
  await page.getByRole("tab", { name: "Output", exact: true }).click();
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("button", { name: "← Back" }).click();
  await expect(page.locator(".cm-exec-active-line")).toBeVisible();
  await page.screenshot({
    path: `test-results/kikiza-live-${testInfo.project.name}.png`,
    fullPage: true,
  });

  // 2. Hostile XSS/SVG/ANSI/BiDi output stays inert plain text!
  nextScenario = "hostile";
  await page.getByRole("button", { name: "Run", exact: true }).click();
  const stdoutBox = page.getByTestId("live-stdout");
  await expect(stdoutBox).toContainText("REDlink");
  await expect(stdoutBox).toContainText("<img src=x");
  expect(await stdoutBox.locator("img, svg").count()).toBe(0);
  expect(
    await page.evaluate(() => (window as unknown as { __xss?: number }).__xss),
  ).toBeUndefined();

  // 3. Malformed trace schema warning displayed safely.
  nextScenario = "malformed_trace";
  await page.getByRole("button", { name: "Trace", exact: true }).click();
  await expect(
    page.getByText(/Unsupported trace schema version/i),
  ).toBeVisible();

  // 4. Worker unavailable fails closed cleanly.
  nextScenario = "worker_unavailable";
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByTestId("execution-status-pill")).toHaveText(
    "Worker unavailable",
  );
  await expect(page.getByText(/fails closed/i)).toBeVisible();

  // 5. Execution disabled (503) notice.
  nextScenario = "disabled_503";
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText(/Live compiler worker offline/i)).toBeVisible();

  // 6. Auth expiry (401) notice.
  nextScenario = "auth_401";
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText(/Authentication required:/i)).toBeVisible();

  // Check zero page-level horizontal overflow on desktop & mobile!
  const overflowX = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(overflowX).toBe(false);

  const unexpectedErrors = consoleErrors.filter(
    (msg) => !msg.includes("status of 401") && !msg.includes("status of 503"),
  );
  expect(unexpectedErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
