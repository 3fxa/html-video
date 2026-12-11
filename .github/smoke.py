"""Smoke-test a clean installation without using the developer's skill directory."""
import argparse
from contextlib import contextmanager
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import urljoin
from urllib.request import urlopen

REPO = Path(__file__).resolve().parents[1]
TEMPLATE = """<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="assets/player.css">
<main id="player"><div id="frame"><canvas width="90" height="160"></canvas></div></main>
<script src="assets/player.js"></script><script>
const ui = HVP.mount(document.querySelector('#player'), {
  frame: document.querySelector('#frame'), title: '测试', duration: 2,
  shots: [{start: 0, end: 2, thumb: document.querySelector('canvas').toDataURL()}],
  cues: [{start: 0, end: 2, text: '示例'}],
  seek() {}, toggle() {}, rate() {}, exportVideo: HVP.packedExport('./exports/')
});
ui.ready();
</script>"""


@contextmanager
def serve(skill, page):
    process = subprocess.Popen(
        [sys.executable, skill / "scripts/preview.py", page, "--port", "0"],
        stdout=subprocess.PIPE, text=True, encoding="ascii", cwd=page.parent,
    )
    try:
        url = process.stdout.readline().strip()
        assert url.startswith("http://localhost:"), url
        yield url
    finally:
        process.terminate()
        process.wait(timeout=5)


def check_export(skill, project, url):
    # Only the CI browser job needs this dependency.
    from playwright.sync_api import sync_playwright

    movie, voice = project / "样片.mp4", project / "配音.wav"
    ffmpeg = ["ffmpeg", "-v", "error", "-nostdin", "-f", "lavfi", "-i"]
    subprocess.run(ffmpeg + ["color=s=90x160:r=24:d=2", "-c:v", "libx264",
                             "-bf", "0", "-video_track_timescale", "120000", movie], check=True)
    subprocess.run(ffmpeg + ["sine=d=2", voice], check=True)
    subprocess.run([sys.executable, skill / "scripts/pack_export.py", "--video", movie,
                    "--voice", voice, "--output", project / "exports", "--rates", "125"], check=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page()
        page.goto(url)
        page.locator('[data-id="speedButton"]').click()
        for _ in range(5):
            page.locator('[data-id="rate"]').press("ArrowRight")
        page.locator('[data-id="rate"]').press("Enter")
        target = project / "成片.mp4"
        with page.expect_download() as download:
            page.locator('[data-id="save"]').click()
        download.value.save_as(target)
        browser.close()

    streams = json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_streams", "-of", "json", target]
    ))["streams"]
    video, audio = streams
    assert (video["codec_name"], video["width"], video["height"]) == ("h264", 90, 160)
    assert audio["codec_name"] == "aac"
    assert all(abs(float(s["duration"]) - 1.6) < 0.03 for s in streams)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--export", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="html-video-preview-ci-") as folder:
        skill = Path(folder) / "用户 目录" / "skills" / "html-video-preview"
        shutil.copytree(REPO, skill, ignore=shutil.ignore_patterns(".git", ".github"))
        assert (skill / "SKILL.md").is_file()
        project = Path(folder) / "影片 project"
        project.mkdir()
        shutil.copytree(skill / "assets", project / "assets")
        page = project / "预览 video.html"
        page.write_text(TEMPLATE, encoding="utf-8")
        with serve(skill, page) as url:
            with urlopen(url, timeout=10) as response:
                assert "/__hvp_reload" in response.read().decode("utf-8")
            with urlopen(url + "?render=1", timeout=10) as response:
                assert response.read() == page.read_bytes()
            with urlopen(urljoin(url, "assets/player.js"), timeout=10) as response:
                assert response.read() == (project / "assets/player.js").read_bytes()
            if args.export:
                check_export(skill, project, url)


if __name__ == "__main__":
    main()
