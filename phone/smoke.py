"""Open every state in the demo gallery on an emulator, in both looks and both themes, and keep a picture of each.

    python3 phone/smoke.py out/            all of them
    python3 phone/smoke.py out/ idle ask   only these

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
    out = pathlib.Path(sys.argv[1])
    names = sys.argv[2:] or scenes()
    for flag in ("window_animation_scale", "transition_animation_scale"):
        adb("shell", "settings", "put", "global", flag, "0")
    adb("logcat", "-c")
    adb("shell", "am", "start", "-W", "-n", f"{APP}/.MainActivity")
    time.sleep(8)
    shoot(out / "first-run.png")
    bad = []
    for look in ("companion", "simple"):
        for theme in ("dark", "light"):
            for name in names:
                since = adb("shell", "date", "+%m-%d_%H:%M:%S.000").strip().replace("_", " ")
                url = f"auren://demo/{name}?look={look}\\&theme={theme}"
                adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", url, APP)
                if name == "share":
                    adb("shell", "am", "start", "-W", "-n", f"{APP}/app.auren.core.ShareActivity",
                        "-a", "android.intent.action.SEND", "-t", "text/plain", "--es", "android.intent.extra.TEXT", "Hello")
                time.sleep(1.6)
                shoot(out / f"{look}-{theme}" / f"{name}.png")
                log = [x for x in adb("logcat", "-d", "-T", since).splitlines() if BROKEN.search(x)]
                if log or not adb("shell", "pidof", APP).strip():
                    bad.append(f"{look} {theme} {name}: {log[0] if log else 'the app stopped'}")
                    print(*log[:12], sep="\n")
                if name == "share":
                    adb("shell", "input", "keyevent", "BACK")
    (out / "logcat.txt").write_text(adb("logcat", "-d"))
    print("\n".join(bad) or "every scene was drawn")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
