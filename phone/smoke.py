"""Open every state in the demo gallery on an emulator, in one look and theme, and keep a picture of each.

    python3 phone/smoke.py out/ companion dark            all of them
    python3 phone/smoke.py out/ simple light idle ask     only these

It fails when the app stops, or when a page couldn't be drawn. Only a preview build has the gallery (src/demo.ts).
"""
import pathlib
import re
import subprocess
import sys
import time

APP = "app.auren.preview"
HERE = pathlib.Path(__file__).parent
BROKEN = re.compile(r"\bE (AndroidRuntime|ReactNativeJS)\b|Fatal signal")


def adb(*args: str, binary: bool = False):
    out = subprocess.run(["adb", *args], capture_output=True, timeout=60).stdout
    return out if binary else out.decode(errors="replace")


def scenes() -> list[str]:
    body = (HERE / "src/demo.ts").read_text().split("const SCENES", 1)[1].split("\n};", 1)[0]
    return re.findall(r"^  '?([\w-]+)'?: \(\) =>", body, re.M)


def shoot(path: pathlib.Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(adb("exec-out", "screencap", "-p", binary=True))


def main() -> int:
    out, look, theme = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    adb("shell", "settings", "put", "global", "window_animation_scale", "0")
    # A slow emulator's own launcher must not lie over the pictures.
    adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")
    adb("logcat", "-c")
    adb("shell", "am", "start", "-W", "-n", f"{APP}/.MainActivity")
    time.sleep(6)
    shoot(out / "first-run.png")
    bad = []
    for n, name in enumerate(sys.argv[4:] or scenes()):
        since = adb("shell", "date", "+%m-%d_%H:%M:%S.000").strip().replace("_", " ")
        url = f"auren://demo/{name}?look={look}\\&theme={theme}"
        adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", url, APP)
        if name == "share":
            adb("shell", "am", "start", "-W", "-n", f"{APP}/app.auren.core.ShareActivity",
                "-a", "android.intent.action.SEND", "-t", "text/plain", "--es", "android.intent.extra.TEXT", "Hello")
        # The emulator is slow: what moves has to have come to rest before the picture.
        time.sleep(8 if n == 0 else 3)
        shoot(out / f"{name}.png")
        log = [x for x in adb("logcat", "-d", "-T", since).splitlines() if BROKEN.search(x)]
        if log or not adb("shell", "pidof", APP).strip():
            bad.append(f"{name}: {log[0] if log else 'the app stopped'}")
            print(*log[:12], sep="\n")
    (out / "logcat.txt").write_text(adb("logcat", "-d"))
    print("\n".join(bad) or "every scene was drawn")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
