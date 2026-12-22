#!/usr/bin/env python3
"""Render the video that presents the six instructors (web/intro.js) and encode it to MP4.

The browser draws the frames: this opens the page, gets every frame from it and passes it to ffmpeg. It ends when the video does.

Examples:
  python3 render_intro.py                        # out/intro/instructors.mp4
  python3 render_intro.py --out out/intro/v2.mp4
  python3 render_intro.py --no-open              # open the address it prints yourself
"""
import argparse
import functools
import hashlib
import http.server
import json
import pathlib
import subprocess
import sys
import threading
import webbrowser

ROOT = pathlib.Path(__file__).resolve().parent


class Render:
    """The video being made: frames in order, all different (two equal ones mean that the page froze)."""

    def __init__(self, out: pathlib.Path, crf: int):
        self.out, self.crf = out, crf
        self.ffmpeg = None
        self.done, self.error = threading.Event(), ""

    def start(self, info: dict):
        if self.ffmpeg:
            raise ValueError("it is already rendering: run the script again")
        self.frames, self.next, self.last = int(info["frames"]), 0, b""
        width, height, fps = int(info["width"]), int(info["height"]), int(info["fps"])
        self.size = width * height * 4
        self.out.parent.mkdir(parents=True, exist_ok=True)
        # WebGL gives the rows from the bottom up.
        self.ffmpeg = subprocess.Popen(
            ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{width}x{height}",
             "-r", str(fps), "-i", "-", "-vf", "vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
             "-c:v", "libx264", "-preset", "slow", "-crf", str(self.crf), "-colorspace", "bt709",
             "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", str(self.out)],
            stdin=subprocess.PIPE)

    def frame(self, number: int, pixels: bytes):
        if not self.ffmpeg or number != self.next or len(pixels) != self.size:
            raise ValueError(f"unexpected frame {number}, {len(pixels)} bytes")
        digest = hashlib.sha1(pixels).digest()
        if digest == self.last:
            raise ValueError(f"frame {number} is the same as the one before: the page froze")
        self.ffmpeg.stdin.write(pixels)
        self.next, self.last = number + 1, digest
        if self.next % 60 == 0 or self.next == self.frames:
            print(f"{self.next}/{self.frames} frames", flush=True)

    def end(self):
        if not self.ffmpeg or self.next != self.frames:
            raise ValueError(f"only {self.next}/{self.frames} frames" if self.ffmpeg else "nothing was rendered")
        self.ffmpeg.stdin.close()
        if self.ffmpeg.wait():
            raise ValueError("ffmpeg failed")
        self.done.set()

    def fail(self, error: str):
        self.error = error
        if self.ffmpeg and self.ffmpeg.poll() is None:
            self.ffmpeg.kill()
        self.done.set()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, render: Render, **kwargs):
        self.render = render
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")   # the page always runs the current code
        super().end_headers()

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        try:
            if self.path == "/start":
                self.render.start(json.loads(body))
            elif self.path.startswith("/frame/"):
                self.render.frame(int(self.path.removeprefix("/frame/")), body)
            elif self.path == "/end":
                self.render.end()
            else:
                self.send_error(404)
                return
        except (ValueError, KeyError, OSError) as e:
            answer = str(e).encode()
            self.send_response(400)
            self.send_header("Content-Length", str(len(answer)))
            self.end_headers()
            self.wfile.write(answer)
            self.render.fail(str(e))
            return
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=pathlib.Path, default=ROOT / "out/intro/instructors.mp4")
    ap.add_argument("--crf", type=int, default=16, help="quality of the H.264: lower is better and bigger")
    ap.add_argument("--port", type=int, default=8768)
    ap.add_argument("--no-open", action="store_true", help="do not open the browser")
    args = ap.parse_args()

    render = Render(args.out, args.crf)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), functools.partial(Handler, render=render))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://localhost:{args.port}/web/intro.html?render"
    print(f"Rendering in the browser: {url}", flush=True)
    if not args.no_open:
        webbrowser.open(url)
    try:
        render.done.wait()
    except KeyboardInterrupt:
        render.fail("stopped")
    server.shutdown()
    if render.error:
        print(f"Error: {render.error}", file=sys.stderr)
        return 1
    print(args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
