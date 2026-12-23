"""UI smoke check for the disposable GitHub Actions emulator."""
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET

shots = Path("screens")
shots.mkdir(exist_ok=True)


def adb(*args):
    return subprocess.check_output(["adb", *map(str, args)], timeout=30)


def capture(name):
    time.sleep(0.65)
    (shots / f"{name}.png").write_bytes(adb("exec-out", "screencap", "-p"))


def find(label):
    for _ in range(6):
        adb("shell", "uiautomator", "dump", "/sdcard/preview-ui.xml")
        root = ET.fromstring(adb("exec-out", "cat", "/sdcard/preview-ui.xml"))
        for node in root.iter("node"):
            if label in (node.get("content-desc"), node.get("text")):
                return list(map(int, re.findall(r"\d+", node.get("bounds"))))
        time.sleep(0.5)
    capture("failure")
    print(ET.tostring(root, encoding="unicode")[:6000])
    raise AssertionError(f"Missing {label}")


def tap(label):
    x, y, right, bottom = find(label)
    adb("shell", "input", "tap", (x + right) // 2, (y + bottom) // 2)
    time.sleep(0.7)


adb("install", "-r", "Auren-Preview.apk")
adb("shell", "am", "start", "-W", "-n", "app.auren.deskpreview/.MainActivity")
time.sleep(4)
capture("home")
tap("Inbox")
find("Open Manali")
capture("inbox")
tap("Back to desk")
tap("Conversations")
find("Play music")
capture("chat")
tap("Play music")
find("Pause music")
tap("Back to desk")
tap("Type a request")
adb("shell", "input", "text", "Tell%sMira%shello")
capture("typing")
tap("Submit request")
find("Decline")
capture("approval")
tap("Decline")
find("Declined. Nothing was sent.")
