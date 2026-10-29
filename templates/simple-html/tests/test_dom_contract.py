"""Zero-dependency DOM, CSS custom property, and JS contract tests for {{APP_NAME}}."""

from __future__ import annotations

import re
import shutil
import subprocess
from html.parser import HTMLParser
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
INDEX_PATH = BASE_DIR / "index.html"
APP_JS_PATH = BASE_DIR / "app.js"

REQUIRED_CSS_TOKENS = (
    "--background",
    "--foreground",
    "--card",
    "--primary",
    "--accent",
    "--border",
)
HEX_COLOR_RE = re.compile(r"#[0-9a-fA-F]{3,8}\b")
UNREPLACED_TOKEN_RE = re.compile(r"\{\{[A-Z0-9_]+\}\}")


class _DocumentInspector(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.metas: list[dict[str, str]] = []
        self.scripts: list[dict[str, str]] = []
        self.canvas_ids: list[str] = []
        self._in_style = False
        self.style_blocks: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if tag.lower() == "meta":
            self.metas.append(attr_map)
        elif tag.lower() == "script":
            self.scripts.append(attr_map)
        elif tag.lower() == "canvas" and "id" in attr_map:
            self.canvas_ids.append(attr_map["id"])
        elif tag.lower() == "style":
            self._in_style = True
            self.style_blocks.append("")

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "style":
            self._in_style = False

    def handle_data(self, data: str) -> None:
        if self._in_style and self.style_blocks:
            self.style_blocks[-1] += data


def _strip_root_blocks(css_text: str) -> str:
    """Remove `:root { ... }` declaration blocks to verify zero hex literals elsewhere."""
    return re.sub(r":root\s*\{[^}]*\}", "", css_text, flags=re.DOTALL)


def test_index_html_viewport_and_canvas_mount() -> None:
    html = INDEX_PATH.read_text(encoding="utf-8")
    inspector = _DocumentInspector()
    inspector.feed(html)

    viewport_metas = [
        m for m in inspector.metas if m.get("name", "").lower() == "viewport"
    ]
    assert len(viewport_metas) == 1
    assert "width=device-width" in viewport_metas[0].get("content", "")
    assert "initial-scale=1.0" in viewport_metas[0].get("content", "")
    assert "app-canvas" in inspector.canvas_ids


def test_adaptive_css_custom_properties_and_zero_hardcoded_hex_outside_root() -> None:
    html = INDEX_PATH.read_text(encoding="utf-8")
    inspector = _DocumentInspector()
    inspector.feed(html)

    combined_css = "\n".join(inspector.style_blocks)
    assert "@media (prefers-color-scheme: dark)" in combined_css
    for token in REQUIRED_CSS_TOKENS:
        assert token in combined_css, f"Missing adaptive CSS custom property: {token}"

    non_root_css = _strip_root_blocks(combined_css)
    assert HEX_COLOR_RE.findall(non_root_css) == [], (
        "Hardcoded hex colors are forbidden outside :root CSS token definitions."
    )


def test_file_protocol_cors_safe_script_loading() -> None:
    html = INDEX_PATH.read_text(encoding="utf-8")
    inspector = _DocumentInspector()
    inspector.feed(html)

    external_module_scripts = [
        s
        for s in inspector.scripts
        if s.get("type", "").lower() == "module" and s.get("src", "").strip()
    ]
    assert external_module_scripts == [], (
        "External <script type='module' src='...'> triggers CORS errors on file:// origins."
    )
    assert any(s.get("type", "").lower() == "module" for s in inspector.scripts)


def test_no_unreplaced_scaffolding_tokens() -> None:
    html = INDEX_PATH.read_text(encoding="utf-8")
    js = APP_JS_PATH.read_text(encoding="utf-8")
    assert UNREPLACED_TOKEN_RE.findall(html) == []
    assert UNREPLACED_TOKEN_RE.findall(js) == []


def test_app_js_hidpi_css_token_resolution_and_syntax() -> None:
    js = APP_JS_PATH.read_text(encoding="utf-8")
    assert HEX_COLOR_RE.findall(js) == [], "Hardcoded hex colors are forbidden in app.js."
    assert "devicePixelRatio" in js
    assert "ctx.scale(" in js
    assert "getComputedStyle(document.documentElement)" in js
    assert "getPropertyValue('--primary').trim()" in js
    assert "localStorage" in js

    node_bin = shutil.which("node")
    if node_bin:
        check = subprocess.run(
            [node_bin, "--check", str(APP_JS_PATH)],
            capture_output=True,
            text=True,
            check=False,
        )
        assert check.returncode == 0, check.stderr
