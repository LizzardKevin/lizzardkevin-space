"""Serve the unpacked SPACE gallery locally, with seeking for audio and video."""

import os
import re
import webbrowser
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import ClassVar


class SpacePreview(SimpleHTTPRequestHandler):
    extensions_map: ClassVar = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".wasm": "application/wasm",
        ".mp4": "video/mp4",
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".webp": "image/webp",
        ".glb": "model/gltf-binary",
        ".woff2": "font/woff2",
    }

    def end_headers(self):
        # The site and sandboxed STUDIO share cached modules and fonts.
        if self.path.startswith((
            "/assets/", "/fonts/", "/audio/", "/studio/", "/exhibits/", "/volumes/", "/covers/",
        )):
            self.send_header("Vary", "Origin")
            if self.headers.get("Origin") == "null":
                self.send_header("Access-Control-Allow-Origin", "null")
        super().end_headers()

    def send_head(self):
        self.remaining = None
        path = Path(self.translate_path(self.path))
        if path.is_dir():
            path = path / "index.html"
        if not path.is_file():
            if "text/html" not in self.headers.get("Accept", ""):
                self.send_error(HTTPStatus.NOT_FOUND)
                return None
            # Keep the original URL so the app can offer its gallery navigation.
            index = Path(self.directory) / "index.html"
            self.send_response(HTTPStatus.NOT_FOUND)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(index.stat().st_size))
            self.end_headers()
            return index.open("rb")

        if path.suffix not in {".mp4", ".mp3", ".wav"}:
            return super().send_head()

        length = path.stat().st_size
        start, end = 0, length - 1
        requested = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        if requested and any(requested.groups()):
            first, last = requested.groups()
            if first:
                start = int(first)
                if last:
                    end = min(end, int(last))
            else:
                start = max(0, length - int(last))
            if start > end:
                self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                self.send_header("Content-Range", f"bytes */{length}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return None
            self.send_response(HTTPStatus.PARTIAL_CONTENT)
            self.send_header("Content-Range", f"bytes {start}-{end}/{length}")
        else:
            self.send_response(HTTPStatus.OK)

        self.remaining = end - start + 1
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Type", self.guess_type(str(path)))
        self.send_header("Content-Length", str(self.remaining))
        self.end_headers()
        media = path.open("rb")
        media.seek(start)
        return media

    def copyfile(self, source, outputfile):
        try:
            if self.remaining is None:
                return super().copyfile(source, outputfile)
            while self.remaining:
                block = source.read(min(65536, self.remaining))
                if not block:
                    break
                outputfile.write(block)
                self.remaining -= len(block)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            # Scrubbing a video cancels the previous media request.
            pass

    def log_request(self, code="-", size="-"):
        if int(code) >= 400:
            super().log_request(code, size)


def serve(directory, port, *, open_browser=True):
    if not (directory / "index.html").is_file():
        raise SystemExit("Start SPACE from the extracted gallery folder.")
    handler = partial(SpacePreview, directory=str(directory))
    with ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"LizzardKevin SPACE   {url}\nCtrl+C to stop", flush=True)
        if open_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    serve(Path(__file__).resolve().parent, int(os.environ.get("PORT", "8080")))
