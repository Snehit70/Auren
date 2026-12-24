"""Measure launch, PipeWire streaming and first non-silent monitor buffer on CI's private null sink."""

import os
import subprocess
import time
from array import array
from pathlib import Path
from statistics import median

clip = Path(__file__).resolve().parents[2] / "mascot/mascots/neri/voices/bubble/lift.flac"
record = ["pw-record", "--target=neri", "--latency=12ms", "--channels=1", "--rate=48000",
          "--format=s16", "--properties=stream.capture.sink=true", "-"]
play = ["pw-play", "--verbose", "--media-role=Notification", "--latency=12ms", "--volume=0.36", str(clip)]
times = []
with subprocess.Popen(record, stdout=subprocess.PIPE, bufsize=0) as monitor:
    try:
        for _ in range(6):
            # Start from a quiet graph, with no old samples in the pipe.
            for _ in range(25):
                if not os.read(monitor.stdout.fileno(), 1024):
                    raise RuntimeError("No monitor")
            before = time.monotonic()
            with subprocess.Popen(play, stderr=subprocess.PIPE, text=True) as player:
                for line in player.stderr:
                    if line.rstrip().endswith(" -> streaming"):
                        break
                else:
                    raise RuntimeError("No streaming marker")
                stream = time.monotonic()
                while True:
                    data = os.read(monitor.stdout.fileno(), 1024)
                    if not data:
                        raise RuntimeError("Lost monitor")
                    if max(map(abs, array("h", data))) > 100:
                        break
                heard = time.monotonic()
                player.communicate()
            times.append(((stream - before) * 1000, (heard - before) * 1000, (heard - stream) * 1000))
            print("launch to streaming %.1f ms, launch to monitor %.1f ms, difference %.1f ms" % times[-1], flush=True)
    finally:
        monitor.terminate()
print("medians (ms)", [round(median(column), 1) for column in zip(*times, strict=True)])
