import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";

const DESKTOP_ROOT = path.resolve(import.meta.dirname, "..");
const REPO_ROOT = path.resolve(DESKTOP_ROOT, "../..");

async function sha256(filePath: string): Promise<string> {
  const buf = await fs.readFile(filePath);
  return createHash("sha256").update(buf).digest("hex");
}

test("Scenario B end-to-end: drop video, Uzbek captions, nudge timing, 7x9 & shortcuts, security & non-overwrite export", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "nc-e2e-"));
  const userDataDir = path.join(tmpDir, "userdata");
  const mediaDir = path.join(tmpDir, "media");
  const socketPath = path.join(tmpDir, "studio.sock");
  await fs.mkdir(userDataDir, { recursive: true });
  await fs.mkdir(mediaDir, { recursive: true });

  const fixtureVideo = path.join(REPO_ROOT, "tests/fixtures/namuna-10s.mp4");
  const droppedVideo = path.join(mediaDir, "namuna-10s.mp4");
  await fs.copyFile(fixtureVideo, droppedVideo);
  const originalHash = await sha256(droppedVideo);

  const mainEntry = path.join(DESKTOP_ROOT, "out/main/index.js");

  const electronApp = await electron.launch({
    args: ["--no-sandbox", mainEntry],
    env: {
      ...process.env,
      DISPLAY: process.env.DISPLAY ?? ":99",
      NODIRCUTS_USER_DATA: userDataDir,
      NODIRCUTS_SOCKET_PATH: socketPath,
      HYPERFRAMES_NO_TELEMETRY: "1",
      DO_NOT_TRACK: "1",
    },
  });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  try {

    const page = await electronApp.firstWindow();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.waitForSelector('[data-testid="desktop-shell"]');
    await page.evaluate(() => document.fonts.ready);

    // 1. Verify Electron security hardening from renderer perspective
    const diag = await page.evaluate(() => window.nodircuts.getSecurityDiagnostics());
    expect(diag.contextIsolation).toBe(true);
    expect(diag.nodeIntegration).toBe(false);
    expect(diag.sandbox).toBe(true);
    expect(diag.blockedExternalAttempts).toBe(0);

    const hasNodeGlobals = await page.evaluate(() => ({
      hasRequire: typeof (window as unknown as Record<string, unknown>).require !== "undefined",
      hasProcess: typeof (window as unknown as Record<string, unknown>).process !== "undefined",
    }));
    expect(hasNodeGlobals.hasRequire).toBe(false);
    expect(hasNodeGlobals.hasProcess).toBe(false);

    // 2. Verify Schibsted Grotesk font loaded and minimum window 1180x740 has 0 horizontal overflow
    await page.setViewportSize({ width: 1180, height: 740 });
    const fontAndOverflow = await page.evaluate(() => ({
      fontLoaded: document.fonts.check("14px 'Schibsted Grotesk'"),
      overflowPx: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      text: document.body.innerText,
    }));
    expect(fontAndOverflow.fontLoaded).toBe(true);
    expect(fontAndOverflow.overflowPx).toBeLessThanOrEqual(0);
    expect(fontAndOverflow.text).toContain("Bosh sahifa");
    expect(fontAndOverflow.text).toContain("\u02BB"); // ʻ

    // 3. Test keyboard shortcuts: ? (Shortcuts dialog) and Cmd/Ctrl+K (Command palette)
    await page.keyboard.press("?");
    await expect(page.locator("#dialog-shortcuts")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#dialog-shortcuts")).toBeHidden();

    await page.keyboard.press("Control+k");
    await expect(page.locator("#dialog-palette")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#dialog-palette")).toBeHidden();

    // 4. Scenario B Step 1: Drop / select loose video on Bosh sahifa
    await page.setInputFiles('[data-testid="home-file-input"]', droppedVideo);
    await expect(page.locator('[data-testid="nav-editor"]')).toHaveAttribute(
      "aria-current",
      "page",
    );

    // 5. Scenario B Step 2: Open Subtitrlar, verify branded Uzbek captions & nudge timing +-50ms
    await page.click('[data-testid="nav-captions"]');
    await expect(page.locator('[data-testid="cue-row-cap-auto-1"]')).toBeVisible();

    const timeBefore = await page
      .locator('[data-testid="cue-time-cap-auto-1"]')
      .innerText();
    await page.click('[data-testid="cue-nudge-plus-cap-auto-1"]');
    await expect(page.locator('[data-testid="cue-time-cap-auto-1"]')).not.toHaveText(
      timeBefore,
    );
    await page.click('[data-testid="cue-nudge-minus-cap-auto-1"]');
    await expect(page.locator('[data-testid="cue-time-cap-auto-1"]')).toHaveText(
      timeBefore,
    );

    // Check input-focus guard: pressing '?' inside textarea must NOT open Shortcuts dialog
    await page.click('[data-testid="cue-input-cap-auto-1"]');
    await page.keyboard.press("?");
    await expect(page.locator("#dialog-shortcuts")).toBeHidden();

    // Blur input and test J/K/L + Tap Sync + Cmd/Ctrl+Z undo & Shift+Ctrl+Z redo
    await page.locator('[data-testid="btn-toggle-tapsync"]').focus();
    await page.keyboard.press("l");
    await page.keyboard.press("k");

    await page.click('[data-testid="btn-toggle-tapsync"]');
    await expect(page.locator('[data-testid="btn-tapsync-stamp"]')).toBeVisible();
    await page.click('[data-testid="btn-tapsync-stamp"]');
    await page.click('[data-testid="btn-toggle-tapsync"]');

    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+Shift+z");

    // 6. Visit Brend & Sozlamalar screens & test 9 matrix state pills with 0 overflow
    await page.click('[data-testid="nav-brand"]');
    await expect(page.locator('[data-testid="btn-apply-brand-all"]')).toBeVisible();

    await page.click('[data-testid="nav-settings"]');
    await page.click('[data-testid="settings-btn-check-agent"]');
    await expect(page.locator('[data-testid="topbar-agent-badge"]')).toContainText(
      "ulangan",
    );

    for (const stateId of [
      "empty",
      "loading",
      "working_agent",
      "success",
      "warning",
      "error",
      "missing_file",
      "low_disk",
      "agent_disconnected",
      "live",
    ]) {
      await page.click(`[data-testid="state-pill-${stateId}"]`);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    // 7. Scenario B Step 3: Quality check + non-overwrite export (scenario-b.mp4 -> scenario-b-2.mp4)
    await page.click('[data-testid="nav-export"]');
    await page.click('[data-testid="btn-run-quality"]');
    await expect(page.locator(".checklist-row").first()).toBeVisible();

    await page.fill('[data-testid="export-filename-input"]', "scenario-b.mp4");
    await page.click('[data-testid="btn-start-export"]');
    await expect(page.locator('[data-testid="export-job-list"]')).toContainText(
      "scenario-b.mp4",
    );
    await expect(page.locator('[data-testid="export-job-list"]')).toContainText(
      "completed",
    );

    // Second export with same name must produce scenario-b-2.mp4 (never overwrite!)
    await page.click('[data-testid="btn-start-export"]');
    await expect(page.locator('[data-testid="export-job-list"]')).toContainText(
      "scenario-b-2.mp4",
    );

    // Test "Finderʼda koʻrsatish" button gracefully handles headless Linux
    const revealBtn = page.locator('[data-testid^="btn-reveal-"]').first();
    await revealBtn.click();
    await expect(page.locator('[data-testid="finder-reveal-note"]')).toBeVisible();

    // 8. Verify source video SHA-256 untouched, zero external network blocks, and zero console/page errors
    const finalDiag = await page.evaluate(() => window.nodircuts.getSecurityDiagnostics());
    expect(finalDiag.blockedExternalAttempts).toBe(0);
    const finalHash = await sha256(droppedVideo);
    expect(finalHash).toBe(originalHash);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  } finally {
    await electronApp.close();
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
});
