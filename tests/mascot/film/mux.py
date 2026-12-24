"""Lay the actual cries under their first frame. 30 fps gives exactly 1600 audio samples per frame."""

import re
import subprocess
import sys
from pathlib import Path

folder = Path(sys.argv[1])
voice = folder.name
voices = Path(__file__).resolve().parents[3] / "mascot/mascots/neri/voices"
frames = sorted(folder.glob("*.jpg"))
print(voice, len(frames), "frames", flush=True)
with folder.with_suffix(".txt").open("a") as out:
    for image in frames:
        pose, _, cue = image.stem.partition(" clip ")
        if cue:
            print("clip", cue, file=out)
        print("pose", pose, file=out)
        image.rename(folder / (pose.split()[0] + ".jpg"))
log = folder.with_suffix(".txt").read_text()
clips = re.findall(r"clip (\d+) ([\w-]+) ([.\d]+)", log)
print(voice, clips, flush=True)
expected = ["pet", "lift", "carry", "drop", "work", "done", "question", "oops", "sleepy"]
if len(frames) != 570 or [name.split("-")[0] for _, name, _ in clips] != expected or "Error:" in log or "Unable to assign" in log:
    sys.exit("Wrong cues or QML error. See the film log.")
cmd = ["ffmpeg", "-loglevel", "error", "-framerate", "30", "-i", str(folder / "%04d.jpg")]
mix = []
for i, (frame, name, gain) in enumerate(clips, 1):
    cmd.extend(["-i", str(voices / voice / f"{name}.flac")])
    mix.append(f"[{i}:a]volume={gain},adelay={int(frame) * 1600}S:all=1[c{i}]")
mix.append("".join(f"[c{i}]" for i in range(1, len(clips) + 1)) + f"amix=inputs={len(clips)}:normalize=0,apad[a]")
cmd.extend(["-filter_complex", ";".join(mix), "-map", "0:v", "-map", "[a]", "-shortest", "-c:v", "libx264",
            "-pix_fmt", "yuv420p", "-crf", "17", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart"])
subprocess.run([*cmd, str(folder.with_suffix(".mp4"))], check=True)
