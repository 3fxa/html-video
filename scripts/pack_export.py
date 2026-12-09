#!/usr/bin/env python3
"""Make local HTML download packs from a silent H.264 master and optional narration.

Each rate-specific MP4 reuses the exact same encoded video bytes. The classic JS
sidecars work from file:// without a server, fetch(), screen capture, or WebCodecs.
The master must start at zero; use -bf 0 -video_track_timescale 120000 when encoding.
"""
import argparse
import base64
import json
import math
from fractions import Fraction
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def probe(path, *options):
    raw = subprocess.check_output(["ffprobe", "-v", "error", *options, "-of", "json", str(path)])
    return json.loads(raw)


def streams(path):
    return probe(path, "-show_entries", "stream=codec_type,codec_name,start_time,duration,has_b_frames")["streams"]


def rate_list(arg):
    values = sorted(set(int(item) for item in arg.split(",")))
    if not values or any(not 100 <= rate <= 300 for rate in values):
        raise argparse.ArgumentTypeError("rates must be comma-separated integer percentages from 100 to 300")
    return values


def remux(master, voice, rate, duration, target, fps):
    factor = rate / 100
    seconds = duration / factor
    args = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
            "-itsscale", format(1 / factor, ".17g"), "-i", str(master)]
    if voice:
        args += ["-i", str(voice)]
    # itsscale changes timestamps but not the final packet's duration.
    video_scale = 120000
    bsf = f"setts=duration=round(DURATION*100/{rate})"
    if fps:
        # Exact CFR ticks avoid alternating rounded packet lengths. Some MP4 readers
        # otherwise infer a lower nominal frame rate at 1.35x, 3x, etc.
        actual = fps * Fraction(rate, 100)
        units = max(1, 120000 // actual.numerator)
        video_scale = actual.numerator * units
        step = actual.denominator * units
        bsf = (f"setts=pts=N*{step}:dts=N*{step}:duration={step}"
               f":time_base=1/{video_scale}:prescale=1")
    args += ["-map", "0:v:0", "-c:v", "copy", "-bsf:v", bsf]
    if voice:
        # Keep each tempo stage <= 2 so the pitch-preserving filter does not skip samples.
        tempo = [factor] if factor <= 2 else [math.sqrt(factor)] * 2
        filters = ["asetpts=PTS-STARTPTS", "aresample=48000"]
        filters += [f"atempo={step:.12g}" for step in tempo if step != 1]
        filters += ["apad", f"atrim=duration={seconds:.9f}", "asetpts=N/SR/TB"]
        args += ["-map", "1:a:0", "-af", ",".join(filters), "-c:a", "aac", "-b:a", "96k"]
    else:
        args += ["-an"]
    args += ["-map_metadata", "-1", "-map_chapters", "-1", "-video_track_timescale", str(video_scale),
             "-movie_timescale", "120000", "-movflags", "+faststart", str(target)]
    subprocess.run(args, check=True)
    tracks = streams(target)
    if [s["codec_name"] for s in tracks] != (["h264", "aac"] if voice else ["h264"]):
        raise ValueError("unexpected output tracks")
    for s in tracks:
        if abs(float(s["duration"]) - seconds) > 0.025:
            raise ValueError(f"{rate}%: {s['codec_type']} duration {s['duration']}s, expected {seconds:.6f}s")


def split(path, shared=None):
    """Verify every interleaved packet and every intervening byte, in file order."""
    packets = probe(path, "-select_streams", "v:0", "-show_entries", "packet=pos,size")["packets"]
    data = memoryview(path.read_bytes())
    video = bytearray() if shared is None else memoryview(shared)
    other, runs = bytearray(), []
    pos = video_pos = 0
    for packet in sorted(packets, key=lambda p: int(p["pos"])):
        start, count = int(packet["pos"]), int(packet["size"])
        if start < pos or count <= 0 or start + count > len(data):
            raise ValueError("invalid video packet boundaries")
        if start != pos:
            other.extend(data[pos:start])
            runs.append(pos - start)
        if runs and runs[-1] > 0:
            runs[-1] += count
        else:
            runs.append(count)
        pos = start + count
        if shared is None:
            video.extend(data[start:pos])
        elif video[video_pos:video_pos + count] != data[start:pos]:
            raise ValueError("video bytes differ between rates; check the input codec and remux flags")
        video_pos += count
    if not video_pos or video_pos != len(video):
        raise ValueError("incomplete video sample coverage")
    if pos < len(data):
        other.extend(data[pos:])
        runs.append(pos - len(data))
    # Recheck the JS reconstruction contract against the exact bytes, without allocating a second MP4.
    offsets = [0, 0]
    sources = [memoryview(video), memoryview(other)]
    pos = 0
    for run in runs:
        i, n = int(run < 0), abs(run)
        start = offsets[i]
        if sources[i][start:start+n] != data[pos:pos+n]:
            raise ValueError("MP4 reconstruction mismatch")
        offsets[i] += n
        pos += n
    if pos != len(data) or offsets != [len(video), len(other)]:
        raise ValueError("incomplete reconstruction")
    return (video if shared is None else shared), other, runs


def package(master, voice, output, rates):
    track = next((s for s in streams(master) if s["codec_type"] == "video"), None)
    if not track or track["codec_name"] != "h264" or track.get("has_b_frames", 0):
        raise ValueError("expected an H.264 MP4 master encoded with -bf 0")
    if abs(float(track.get("start_time", 0))) > .001:
        raise ValueError("the video master must start at zero")
    duration = float(track["duration"])
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("invalid video duration")
    if voice and not any(s["codec_type"] == "audio" for s in streams(voice)):
        raise ValueError("no narration stream found")
    fps = None
    if b"prescale " in subprocess.check_output(["ffmpeg", "-hide_banner", "-h", "bsf=setts"], stderr=subprocess.STDOUT):
        timing = probe(master, "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate:packet=duration")
        if len({p.get("duration") for p in timing["packets"]}) == 1:
            nominal = Fraction(timing["streams"][0]["avg_frame_rate"])
            if nominal > 0 and nominal.numerator <= 1000000:
                fps = nominal
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output, prefix=".hvp-build-") as folder:
        work = Path(folder)
        tmp = work / "current.mp4"
        shared = None
        for rate in rates:
            remux(master, voice, rate, duration, tmp, fps)
            shared, other, runs = split(tmp, shared)
            payload = {"rate": rate, "other": base64.b64encode(other).decode("ascii"), "runs": runs}
            (work / f"{rate}.js").write_text("window.HVP_PART=" + json.dumps(payload, separators=(",", ":")) + ";\n", encoding="ascii")
            print(f"{rate}%  {duration*100/rate:.3f}s  {tmp.stat().st_size:,} bytes verified", flush=True)
        files = write_shared(work, shared)
        for name in files + [f"{r}.js" for r in rates]:
            (work / name).replace(output / name)


def write_shared(work, shared):
    size = 6 * 1024 * 1024
    names = []
    for n, pos in enumerate(range(0, len(shared), size)):
        name = f"video-{n}.js"
        names.append(name)
        (work/name).write_bytes(b"window.HVP_SEGMENT='" + base64.b64encode(shared[pos:pos+size]) + b"';\n")
    index = {"size":len(shared), "parts":len(names)}
    (work/"video.js").write_text("window.HVP_VIDEO=" + json.dumps(index) + ";\n", encoding="ascii")
    return names + ["video.js"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", required=True, type=Path, help="silent H.264 MP4 master")
    parser.add_argument("--voice", type=Path, help="aligned narration starting at 0s; omit for silent movies")
    parser.add_argument("--output", required=True, type=Path, help="dedicated directory for the JS sidecars")
    parser.add_argument("--rates", type=rate_list, default=[*range(100, 201, 5), 250, 300], help="integer percentages, e.g. 100,125,300")
    opts = parser.parse_args()
    if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
        parser.error("ffmpeg and ffprobe must be installed")
    try:
        package(opts.video.resolve(), opts.voice.resolve() if opts.voice else None, opts.output.resolve(), opts.rates)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as exc:
        sys.exit(f"Export pack failed: {exc}")


if __name__ == "__main__":
    main()


