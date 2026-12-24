"""What a phone is told beyond state.json (docs/phone.md, "Protocol 2"): the running request's steps, the open
question with its whole text, how questions and requests ended, and which mascot the user picked.

The daemon fills it in and phone_server sends it. Nothing here is on disk: a restarted Auren is another RUN, and
a phone that asks about a request from the run before hears that nobody knows.
"""

from __future__ import annotations

import json
import secrets
import time

from .config import CONFIG_DIR
from .live import did
from .safety import FLOOR, GRANT_TTL, TOKEN_TTL, Pending

PROTO = 2                       # what the server speaks on top of API v1; a phone that says so gets it (`?proto=2`)
RUN = secrets.token_hex(4)      # this run of Auren: another one means what was running or asked is gone
MAX_STEPS = 40
MAX_FULL = 20000                # a question's text past this is cut, and then the phone offers no Yes
MASCOT_FILE = CONFIG_DIR / "mascot.json"


class Steps:
    """The running request's steps, oldest first: {tool, doing, did, at, s, how}. how: "running", then "done",
    "failed" or "asked" (it stopped to ask the user). The brain says when a step begins and the tool runtime how it
    ended, on different threads' schedules, so an end can come first and waits for its step."""

    def __init__(self):
        self.rows: list[dict] = []
        self._early: list[tuple[str, str]] = []

    def begin(self, tool: str, doing: str) -> None:
        now = time.time()
        row = {"tool": tool, "doing": doing, "did": did(doing), "at": now, "s": None, "how": "running"}
        self.rows = [*self.rows, row][-MAX_STEPS:]
        for i, (name, how) in enumerate(self._early):
            if name == tool:
                del self._early[i]
                self.end(tool, how)
                break

    def end(self, tool: str, how: str) -> None:
        row = next((r for r in self.rows if r["tool"] == tool and r["how"] == "running"), None)
        if row is None:
            self._early.append((tool, how))
            return
        row.update(how=how, s=round(time.time() - row["at"], 1))

    def over(self, how: str) -> None:
        """The request ended: a step nobody closed (the brain's own tools say nothing) ends with it."""
        self._early = []
        for r in self.rows:
            if r["how"] == "running":
                r.update(how="done" if how in ("done", "asked") else how, s=round(time.time() - r["at"], 1))


def question(p: Pending) -> dict:
    """One open question as the phone shows it, with nothing cut: the message, who gets it and where, if it
    sends one. complete: False when some of what a yes would approve isn't in here."""
    full = p.full or {}
    out = {"question": str(full.get("question") or p.question)}
    for k in ("text", "to", "app"):
        if full.get(k):
            out[k] = str(full[k])
    complete = full.get("complete") is not False
    for k, v in list(out.items()):
        if len(v) > MAX_FULL:
            out[k], complete = v[:MAX_FULL], False
    return {**out, "complete": complete}


def asking(ask: str, batch: list[Pending], level: str) -> dict:
    """The open questions, which one yes or no answers. carries: at level "task", a yes to these also covers the
    same kinds for the rest of the task (never the kinds that always ask)."""
    questions = [question(p) for p in batch]
    carries = level == "task" and any(p.kinds - FLOOR for p in batch)
    return {"ask": ask, "questions": questions, "complete": all(q["complete"] for q in questions),
            "at": min(p.at for p in batch), "until": min(p.at for p in batch) + TOKEN_TTL,
            **({"carries": GRANT_TTL} if carries else {})}


def mascot() -> dict:
    """The mascot the user picked, and this Auren's version (the phone keeps its own copies of the artwork)."""
    try:
        prefs = json.loads(MASCOT_FILE.read_text())
    except (OSError, ValueError):
        prefs = {}
    name = prefs.get("mascot") if isinstance(prefs, dict) else None
    return {"name": name if isinstance(name, str) and name else "auren", "version": _version()}


def _version() -> str:
    from importlib.metadata import PackageNotFoundError, version
    try:
        return version("auren")
    except PackageNotFoundError:
        return ""
