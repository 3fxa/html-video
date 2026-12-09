#!/usr/bin/env python3
"""Serve a project on localhost and reload HTML when project files change."""

import argparse
import hashlib
import io
import os
import re
import time
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import parse_qs, quote, urlsplit


RELOAD_PATH = "/__hvp_reload"
IGNORED_DIRS = {"node_modules", "__pycache__"}
RANGE = re.compile(r"bytes=(\d*)-(\d*)")
CHUNK = 256 * 1024
RELOAD_SCRIPT = """
<script>
(() => {
  const revision = "%s";
  async function check() {
    try {
      const response = await fetch("/__hvp_reload", {cache: "no-store"});
      if (response.ok && (await response.text()) !== revision) {
        location.reload();
        return;
      }
    } catch {
      // Keep the preview visible while the local server restarts.
    }
    setTimeout(check, 800);
  }
  setTimeout(check, 800);
})();
</script>
"""


class ProjectRevision:
    def __init__(self, root):
        self.root = root
        self.lock = Lock()
        self.checked_at = float("-inf")
        self.value = ""

    def get(self):
        with self.lock:
            now = time.monotonic()
            if now - self.checked_at < 0.35:
                return self.value
            digest = hashlib.sha256()
            for folder, dirs, names in os.walk(self.root):
                dirs[:] = sorted(d for d in dirs if not d.startswith(".") and d not in IGNORED_DIRS)
                for name in sorted(names):
                    if name.startswith("."):
                        continue
                    path = Path(folder, name)
                    try:
                        info = path.stat()
                    except OSError:
                        continue
                    digest.update(os.fsencode(path.relative_to(self.root)))
                    digest.update(f":{info.st_size}:{info.st_mtime_ns}\n".encode())
            self.checked_at = now
            self.value = digest.hexdigest()
            return self.value


class PreviewHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_request(self, code="-", size="-"):
        if urlsplit(self.path).path != RELOAD_PATH:
            super().log_request(code, size)

    def send_head(self):
        host = self.headers.get("Host", "").split(":", 1)[0].lower()
        if host not in {"localhost", "127.0.0.1"}:
            self.send_error(HTTPStatus.FORBIDDEN)
            return None

        url = urlsplit(self.path)
        if url.path == RELOAD_PATH:
            revision = self.server.revision.get()
            return self.send_bytes(revision.encode(), "text/plain; charset=utf-8")

        path = Path(self.translate_path(url.path)).resolve()
        if not path.is_relative_to(self.server.revision.root):
            self.send_error(HTTPStatus.NOT_FOUND)
            return None

        if path.is_dir():
            if not url.path.endswith("/"):
                self.send_response(HTTPStatus.MOVED_PERMANENTLY)
                self.send_header("Location", url._replace(path=url.path + "/").geturl())
                self.send_header("Content-Length", "0")
                self.end_headers()
                return None
            path = (path / "index.html").resolve()
            if not path.is_relative_to(self.server.revision.root):
                self.send_error(HTTPStatus.NOT_FOUND)
                return None

        if path.suffix.lower() in {".html", ".htm"}:
            revision = self.server.revision.get()
            try:
                body = path.read_bytes()
            except OSError:
                self.send_error(HTTPStatus.NOT_FOUND)
                return None
            if parse_qs(url.query).get("render") != ["1"]:
                script = (RELOAD_SCRIPT % revision).encode()
                end = body.lower().rfind(b"</body>")
                body = body + script if end < 0 else body[:end] + script + body[end:]
            return self.send_bytes(body, "text/html; charset=utf-8")

        request_range = self.headers.get("Range")
        if request_range:
            return self.send_range(path, request_range)
        if not path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        return super().send_head()

    def send_bytes(self, body, content_type):
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        return io.BytesIO(body)

    def send_range(self, path, request_range):
        try:
            stream = path.open("rb")
            size = os.fstat(stream.fileno()).st_size
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND)
            return None

        match = RANGE.fullmatch(request_range)
        if match and (match[1] or match[2]):
            start = int(match[1]) if match[1] else max(0, size - int(match[2]))
            stop = min(size - 1, int(match[2])) if match[1] and match[2] else size - 1
        else:
            start, stop = 1, 0
        if start > stop:
            stream.close()
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None

        stream.seek(start)
        self.range_remaining = stop - start + 1
        self.send_response(HTTPStatus.PARTIAL_CONTENT)
        self.send_header("Content-Type", self.guess_type(str(path)))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Range", f"bytes {start}-{stop}/{size}")
        self.send_header("Content-Length", str(self.range_remaining))
        self.end_headers()
        return stream

    def copyfile(self, source, output):
        remaining = getattr(self, "range_remaining", None)
        if remaining is None:
            super().copyfile(source, output)
            return
        while remaining > 0:
            chunk = source.read(min(remaining, CHUNK))
            if not chunk:
                break
            output.write(chunk)
            remaining -= len(chunk)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path, help="HTML page to open")
    parser.add_argument("--root", type=Path, help="project root, defaults to the HTML file's directory")
    parser.add_argument("--port", type=int, default=8765, help="localhost port, or 0 to select a free port")
    args = parser.parse_args()
    html = args.html.resolve()
    root = args.root.resolve() if args.root else html.parent
    if not html.is_file() or html.suffix.lower() not in {".html", ".htm"} or not html.is_relative_to(root):
        parser.error("HTML must be an existing file inside the project root")

    def handler(*handler_args):
        return PreviewHandler(*handler_args, directory=str(root))

    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    except OSError as error:
        parser.exit(1, f"Could not start localhost preview: {error}\n")
    with server:
        server.revision = ProjectRevision(root)
        url = f"http://localhost:{server.server_port}/{quote(html.relative_to(root).as_posix())}"
        print(url, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
