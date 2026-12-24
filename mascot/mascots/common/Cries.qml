import QtQuick

// When a mascot with a voice of its own makes a sound, and which one. It only decides: the host plays the clip
// it names (cry) and cuts it off (hush). It keeps still while the microphone is open and while Auren talks.
Item {
  id: c

  property bool on: false
  property string mood: "idle"
  property bool awaiting: false
  property bool dragging: false
  property bool dancing: false
  property bool danced: false        // the dance came to its end, nobody stopped it
  property bool asleep: false
  property bool talking: false       // Auren's voice is sounding: it also speaks while it works
  property bool elsewhere: false     // asked from a phone: nobody may be at this desk
  property bool stopped: false       // the last request was cancelled, or nothing was said
  property real travel: 0            // how far it has been carried, in px

  signal cry(string clip)
  signal hush()

  readonly property bool still: !on || talking || mood === "listening" || mood === "speaking"
  onStillChanged: if (still) hush()

  // Clips there are several of: never the same one twice in a row.
  readonly property var takes: ({ work: 3, carry: 2 })
  property var lastTake: ({})
  function say(name) {
    if (still) return
    var n = takes[name]
    if (!n) { cry(name); return }
    var i = 1 + Math.floor(Math.random() * n)
    if (i === lastTake[name]) i = i % n + 1
    lastTake[name] = i
    cry(name + "-" + i)
  }

  // ---- a request ---------------------------------------------------------------------------------
  property string lastMood: mood
  property bool woke: false
  property real worked: 0            // seconds of work in this request
  property real nextWork: 0
  property real workGap: 0
  onMoodChanged: {
    if (mood === "listening" || (mood === "thinking" && lastMood === "idle")) worked = 0
    if (mood === "working" && worked === 0) { nextWork = 4; workGap = 9 }
    if (mood === "error" && !elsewhere) say("oops")
    if (lastMood === "starting") woke = true
    lastMood = mood
    if (mood === "idle") Qt.callLater(settled)       // awaiting and the rest arrive with the mood
  }
  onAwaitingChanged: if (awaiting && mood === "idle") Qt.callLater(settled)       // once, also when both change
  function settled() {
    if (mood !== "idle") return
    if (woke) say("hello")
    else if (!elsewhere && awaiting) say("question")
    else if (!elsewhere && !stopped && worked >= 3) say("done")      // a quick answer needs no fanfare
    woke = false
    if (!awaiting) worked = 0
  }

  // ---- hands on ----------------------------------------------------------------------------------
  property real carried: 0           // seconds since it was picked up
  property real nextCarry: 0
  property real travelAt: 0
  onDraggingChanged: {
    if (dragging) { carried = 0; nextCarry = 0.8; travelAt = travel; say("lift") }
    else say("drop")
  }
  property int pets: 0
  property real petAt: 0
  function pet() {                   // every third in a row tickles
    var at = Date.now()
    pets = at - petAt < 3000 ? pets + 1 : 1
    petAt = at
    say(pets % 3 === 0 ? "giggle" : "pet")
  }

  // ---- the rest ----------------------------------------------------------------------------------
  onDancingChanged: if (dancing) say("giggle"); else if (danced && !dragging) say("done")
  property real yawnedAt: 0
  onAsleepChanged: {                 // it dozes off many times a day: one yawn an hour is enough
    if (!asleep || mood !== "idle" || Date.now() - yawnedAt < 3600000) return
    yawnedAt = Date.now()
    say("sleepy")
  }

  function tick(dt) {
    if (mood === "working") {
      worked += dt
      nextWork -= dt
      if (nextWork <= 0) {           // further and further apart in a long job
        if (!elsewhere) say("work")
        nextWork = workGap * (0.8 + Math.random() * 0.6)
        workGap = Math.min(40, workGap * 1.4)
      }
    }
    if (dragging) {
      carried += dt
      if (carried >= nextCarry && travel - travelAt > 160) {      // being held still is no ride
        say("carry")
        nextCarry = carried + 2.2 + Math.random() * 1.8
        travelAt = travel
      }
    }
  }
  Timer { interval: 100; repeat: true; running: c.on && (c.mood === "working" || c.dragging); onTriggered: c.tick(0.1) }
}
