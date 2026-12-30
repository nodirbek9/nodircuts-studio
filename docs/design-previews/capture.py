#!/usr/bin/env python3
"""Reproducible offline capture & audit script for M3A design previews.

Serves docs/design-previews/ over loopback 127.0.0.1:<ephemeral>, aborts any
non-loopback request, verifies fonts, contrast, forbidden CSS, overflow, emojis,
Uzbek typographic apostrophes (U+02BB/U+02BC), and interactive flows, then saves
PNG screenshots at both 1180x740 and 1440x900.
"""
from __future__ import annotations

import functools
import http.server
import json
import os
import re
import socketserver
import sys
import threading
from pathlib import Path
from typing import Any

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(parents=True, exist_ok=True)

EMOJI_RE = re.compile(
    "[\U0001F300-\U0001FAFF\U00002700-\U000027BF\U0001F1E6-\U0001F1FF]"
)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        pass


class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def start_server() -> tuple[ThreadedServer, int]:
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    server = ThreadedServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server, port


def audit_page(page: Any, label: str) -> dict[str, Any]:
    page.evaluate("() => document.fonts.ready")
    info = page.evaluate(
        """() => {
            const loadedFonts = [];
            for (const f of document.fonts) {
                if (f.status === 'loaded') loadedFonts.push(`${f.family}:${f.weight}`);
            }
            const overflowX = document.documentElement.scrollWidth - document.documentElement.clientWidth;

            const badStyles = [];
            for (const el of document.querySelectorAll('*')) {
                const cs = getComputedStyle(el);
                if (cs.backgroundImage && /gradient\\(/i.test(cs.backgroundImage)) {
                    badStyles.push({ tag: el.tagName, prop: 'backgroundImage', val: cs.backgroundImage });
                }
                if (cs.backdropFilter && cs.backdropFilter !== 'none') {
                    badStyles.push({ tag: el.tagName, prop: 'backdropFilter', val: cs.backdropFilter });
                }
                if (cs.boxShadow && cs.boxShadow !== 'none') {
                    badStyles.push({ tag: el.tagName, prop: 'boxShadow', val: cs.boxShadow });
                }
                if (cs.textShadow && cs.textShadow !== 'none') {
                    badStyles.push({ tag: el.tagName, prop: 'textShadow', val: cs.textShadow });
                }
            }

            const bodyText = document.body.innerText || '';
            const has02BB = bodyText.includes('\\u02BB');
            const has02BC = bodyText.includes('\\u02BC');

            function parseRGBA(str) {
                const m = str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
                if (!m) return null;
                return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
            }
            function relLum([r, g, b]) {
                const f = (c) => {
                    c /= 255;
                    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
                };
                return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
            }
            function effectiveBg(el) {
                let cur = el;
                while (cur) {
                    const bg = parseRGBA(getComputedStyle(cur).backgroundColor);
                    if (bg && bg[3] > 0.85) return bg;
                    cur = cur.parentElement;
                }
                return [3, 3, 4, 1];
            }
            function contrastRatio(c1, c2) {
                const l1 = relLum(c1), l2 = relLum(c2);
                const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
                return (hi + 0.05) / (lo + 0.05);
            }

            const lowContrast = [];
            let checkedNodes = 0;
            for (const el of document.querySelectorAll('h1,h2,h3,p,a,button,span,label,div,li,textarea,input,select')) {
                if (el.closest('[hidden]') || el.closest('.sr-only') || el.closest('[aria-hidden="true"]')) continue;
                const r = el.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) continue;
                const directText = Array.from(el.childNodes)
                    .filter(n => n.nodeType === 3 && n.textContent.trim().length > 0)
                    .map(n => n.textContent.trim())
                    .join('');
                if (!directText) continue;
                const fg = parseRGBA(getComputedStyle(el).color);
                if (!fg) continue;
                const bg = effectiveBg(el);
                const ratio = contrastRatio(fg, bg);
                checkedNodes++;
                if (ratio < 4.5) {
                    lowContrast.push({
                        tag: el.tagName,
                        cls: el.className,
                        text: directText.slice(0, 40),
                        ratio: Number(ratio.toFixed(2)),
                    });
                }
            }

            return {
                loadedFonts: Array.from(new Set(loadedFonts)).sort(),
                overflowX,
                badStyles,
                bodyTextLen: bodyText.length,
                bodyTextSample: bodyText,
                has02BB,
                has02BC,
                checkedNodes,
                lowContrast,
            };
        }"""
    )
    emojis = EMOJI_RE.findall(info.pop("bodyTextSample"))
    info["emojis"] = emojis
    info["label"] = label
    return info


def main() -> int:
    server, port = start_server()
    base = f"http://127.0.0.1:{port}"
    console_errors: list[str] = []
    page_errors: list[str] = []
    blocked_requests: list[str] = []
    audits: list[dict[str, Any]] = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1180, "height": 740}, device_scale_factor=1)
            page = context.new_page()

            def handle_route(route: Any) -> None:
                url = route.request.url
                if url.startswith(base) or url.startswith("data:") or url.startswith("blob:"):
                    route.continue_()
                else:
                    blocked_requests.append(url)
                    route.abort()

            page.route("**/*", handle_route)
            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: page_errors.append(str(e)))

            shots = [
                ("index.html", "index-1180x740.png", (1180, 740)),
                ("home.html", "home-1180x740.png", (1180, 740)),
                ("home.html", "home-1440x900.png", (1440, 900)),
                ("editor.html", "editor-1180x740.png", (1180, 740)),
                ("editor.html", "editor-1440x900.png", (1440, 900)),
                ("captions.html", "captions-1180x740.png", (1180, 740)),
                ("captions.html", "captions-1440x900.png", (1440, 900)),
                ("captions.html?tapsync=1", "captions-tapsync-1180x740.png", (1180, 740)),
            ]

            for route_path, filename, (w, h) in shots:
                page.set_viewport_size({"width": w, "height": h})
                page.goto(f"{base}/{route_path}", wait_until="networkidle")
                page.evaluate("() => document.fonts.ready")
                info = audit_page(page, filename)
                audits.append(info)
                page.screenshot(path=str(SHOTS / filename), full_page=False)

            # Interactive smoke tests
            smoke: dict[str, Any] = {}

            # 1) Home state switcher
            page.set_viewport_size({"width": 1180, "height": 740})
            page.goto(f"{base}/home.html", wait_until="networkidle")
            page.click('[data-home-state="empty"]')
            smoke["home_empty_state"] = "Hali loyiha yo\u02bbq" in page.inner_text("#home-projects-region")
            page.click('[data-home-state="low-disk"]')
            smoke["home_low_disk_banner"] = "Diskda joy kam" in page.inner_text("#home-state-banner")

            # 2) Editor: agent toggle, accept draft, owner-wins edit
            page.goto(f"{base}/editor.html", wait_until="networkidle")
            page.click("#btn-toggle-agent")
            smoke["editor_agent_hide"] = page.get_attribute("#agent-panel", "hidden") is not None
            page.click("#btn-toggle-agent")
            smoke["editor_agent_show"] = page.get_attribute("#agent-panel", "hidden") is None
            page.click("#btn-guides-popover")
            smoke["editor_guides_popover"] = page.get_attribute("#guides-popover", "hidden") is None
            page.click("#btn-guides-popover")
            page.fill("#insp-text", "Egasi tahriri sinovi")
            smoke["editor_owner_wins"] = "Egasi bekor qildi" in page.inner_text("#agent-draft-list")
            page.click("#btn-accept-all")
            smoke["editor_accept_all"] = "Kutilayotgan yo\u02bbq" in page.inner_text("#draft-count-label")

            # 3) Captions: nudge, split, merge, ASCII toggle, Tap Sync stamp
            page.goto(f"{base}/captions.html", wait_until="networkidle")
            initial_count = page.locator(".cue-row").count()
            page.locator("[data-split]").first.click()
            smoke["captions_split"] = page.locator(".cue-row").count() == initial_count + 1
            page.locator("[data-merge]").first.click()
            smoke["captions_merge"] = page.locator(".cue-row").count() == initial_count
            page.click("#btn-style-ascii")
            smoke["captions_ascii_toggle"] = "'" in page.inner_text("#captions-preview-text")
            page.click("#btn-style-typographic")
            page.click("#btn-toggle-tapsync")
            page.click("#btn-tapsync-stamp")
            smoke["captions_tapsync_stamp"] = "1 / 6 belgilandi" in page.inner_text("#tapsync-status-text")

            # 4) Dialogs: Command palette & Shortcuts
            page.keyboard.press("Control+k")
            smoke["palette_open"] = page.evaluate("() => document.getElementById('dialog-palette').open")
            page.keyboard.press("Escape")
            page.keyboard.press("?")
            smoke["shortcuts_open"] = page.evaluate("() => document.getElementById('dialog-shortcuts').open")

            browser.close()
    finally:
        server.shutdown()

    report = {
        "console_errors": console_errors,
        "page_errors": page_errors,
        "blocked_requests": blocked_requests,
        "audits": audits,
        "smoke": smoke,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))

    ok = True
    if console_errors or page_errors or blocked_requests:
        ok = False
    for a in audits:
        if a["overflowX"] > 0 or a["badStyles"] or a["emojis"] or a["lowContrast"]:
            ok = False
        if not any(f.startswith("Schibsted Grotesk") for f in a["loadedFonts"]):
            ok = False
        if not (a["has02BB"] and a["has02BC"]):
            ok = False
    if not all(smoke.values()):
        ok = False

    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
