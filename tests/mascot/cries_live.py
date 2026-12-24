"""Run the real mascot on a headless desktop and write down what Neri says (CI only: .github/workflows/mascot.yml).

A stand-in pw-play notes each clip instead of playing it. Needs Quickshell and a running Wayland compositor.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
tmp = Path(tempfile.mkdtemp())
env = dict(os.environ, AUREN_RUNTIME_DIR=str(tmp / "runtime"), QT_QUICK_BACKEND="software", PATH=f"{tmp}/bin:{os.environ['PATH']}")
for key, folder in (("XDG_CONFIG_HOME", "config"), ("XDG_STATE_HOME", "state"), ("XDG_DATA_HOME", "data")):
    env[key] = str(tmp / folder)
    (tmp / folder / "auren").mkdir(parents=True)
(tmp / "runtime").mkdir()
(tmp / "bin").mkdir()
said = tmp / "said"
said.touch()
player = tmp / "bin/pw-play"
player.write_text(f'#!/bin/bash\nfor f; do :; done\n[ -f "$f" ] || echo "MISSING $f" >> {said}\necho "$*" >> {said}\necho "stream state changed paused -> streaming" >&2\nexec sleep 5\n')
player.chmod(0o755)
prefs = tmp / "config/auren/mascot.json"
daemon = subprocess.Popen(["bash", "-c", "exec -a auren sleep 600"])


def put(path, data):
    new = path.with_name("new")
    new.write_text(json.dumps(data))
    new.replace(path)


def state(name, **more):
    put(tmp / "runtime/state.json", {"state": name, "detail": "", "pid": daemon.pid, **more})


def lines():
    return said.read_text().splitlines()


def expect(what, *patterns, within=4.0):
    """The next things she says match these, in order, and nothing else was said."""
    global seen
    end = time.time() + within
    while len(lines()) < seen + len(patterns) and time.time() < end:
        time.sleep(0.05)
    if not patterns:
        time.sleep(within)
    new = lines()[seen:]
    seen += len(new)
    good = len(new) == len(patterns) and all(re.search(p + r"\.flac$", got) for p, got in zip(patterns, new, strict=True))
    print("ok  " if good else "FAIL", what, [n.split("/voices/")[-1] for n in new], flush=True)
    failures.extend([] if good else [what])


def players():
    return subprocess.run(["pgrep", "-fc", "^sleep 5$"], capture_output=True, text=True).stdout.strip()


seen, failures = 0, []
put(prefs, {"mascot": "neri", "neriVoice": "bubble"})
state("idle")
(tmp / "runtime/level").write_text("0.423\n")          # left over from the last request, as on a real desktop
log = (tmp / "log").open("w")
shell = subprocess.Popen(["qs", "-p", str(REPO / "mascot")], env=env, stdout=log, stderr=log)


def ipc(*args):
    out = subprocess.run(["qs", "-p", str(REPO / "mascot"), "ipc", "call", "--", "mascot", *args], env=env, capture_output=True, text=True)
    return out.stdout.strip()


try:
    end = time.time() + 20
    while '"mood":"idle"' not in ipc("state") and time.time() < end:
        time.sleep(0.3)
    print(ipc("state"))
    expect("starting up says nothing", within=2)
    ipc("poke")
    expect("a poke", "bubble/pet")
    time.sleep(0.08)
    if '"cry":"pet"' not in ipc("state"):
        failures.append("streaming did not reach the puppet")
    put(prefs, {"mascot": "neri", "neriVoice": "pip", "neriVolume": 0.5})
    expect("another voice says hello", "pip/hello")
    print("volume", re.search(r"--volume=(\S+)", lines()[-1]).group(1))
    state("listening")
    time.sleep(0.6)
    if players() != "0" or '"cry":' in ipc("state"):
        failures.append("still playing into the microphone")
    ipc("poke")
    expect("nothing while listening", within=1)
    state("thinking")
    state("working", detail="Opening WhatsApp")
    expect("a mutter while working", r"pip/work-\d", within=6)
    time.sleep(1)
    state("idle", detail="Done")
    expect("done", "pip/done")
    state("idle", awaiting=True, question="Send it?", until=time.time() + 60)
    expect("a question", "pip/question")
    for n in range(20):
        (tmp / "runtime/level").write_text(f"0.{30 + n}\n")
        if n == 10:
            ipc("cry", "pet")
        time.sleep(0.05)
    expect("nothing while Auren's voice sounds", within=0.8)
    state("error", detail="No internet")
    expect("sorry", "pip/oops")
    state("idle")
    time.sleep(0.5)
    print("dance:", ipc("dance"))
    expect("a dance", "pip/giggle")
    ipc("reset")
    time.sleep(1.5)
    def giggles():                                     # one as each dance starts
        return sum(line.endswith("giggle.flac") for line in lines())

    before = giggles()
    state("idle", dance=time.time())                   # as the daemon asks, and again before that one is over
    time.sleep(8)
    state("idle", dance=time.time())
    time.sleep(1)
    one, end = giggles() - before, time.time() + 40
    while giggles() < before + 2 and time.time() < end:
        time.sleep(0.2)
    two = giggles() - before
    state("idle", dance=time.time())                   # and once more, but then it is stopped: nothing is left to start
    time.sleep(1)
    ipc("reset")
    time.sleep(3)
    print("dances:", one, two, giggles() - before, ipc("state"))
    if (one, two, giggles() - before) != (1, 2, 2) or '"dancing":false' not in ipc("state"):
        failures.append("another dance")
    seen = len(lines())
    put(prefs, {"mascot": "neri", "neriVoice": "off"})
    time.sleep(0.5)
    ipc("poke")
    expect("off is off", within=1)
    put(prefs, {"mascot": "veyra", "neriVoice": "mochi"})
    time.sleep(0.8)
    ipc("poke")
    expect("only Neri has a voice", within=1)
finally:
    shell.terminate()
    daemon.terminate()
    log.close()
text = (tmp / "log").read_text()
print(text[-6000:])
bad = [line for line in text.splitlines() if re.search(r"ERROR|TypeError|ReferenceError|is not a type|Unable to assign|binding loop", line)]
if failures or bad:
    sys.exit(f"failed: {failures} {bad}")
