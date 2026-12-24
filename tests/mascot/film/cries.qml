import QtQuick
import QtQuick.Window
import "../../../mascot/mascots/common"
import "../../../mascot/mascots/neri"

// qml cries.qml -- <output folder> <voice>. One clock for the puppet, gestures and soundtrack.
Window {
  id: win
  width: 1280; height: 720
  visible: true
  readonly property var args: Qt.application.arguments
  readonly property string out: args[args.length - 2]
  property int n: 0
  property int smileEnd: 0
  property string cue: ""
  Cries {
    id: cries
    outputDelay: 0
    on: true
    voice: win.args[win.args.length - 1]
    dragging: neri.dragging
    mood: neri.mood
    awaiting: neri.awaiting
    asleep: neri.asleep
    function clock() { return win.n / 30 }
    onBounce: { neri.happy = true; neri.jump(); win.smileEnd = win.n + 33 }
    onCry: (name) => {
      win.cue = " clip " + win.n + " " + name + " " + gain
      begin(name)
    }
  }
  Item {
    id: shot
    anchors.fill: parent
    Rectangle {
      anchors.fill: parent
      gradient: Gradient {
        GradientStop { position: 0; color: "#232740" }
        GradientStop { position: 1; color: "#14161f" }
      }
    }
    Neri {
      id: neri
      voiceBox: cries
      manualClock: true
      u: 27
      x: (shot.width - width) / 2 + placeX * u
      y: (shot.height - height) / 2 + (placeY - 0.8) * u
      grabX: 8; grabY: 2
      property int seed: 123
      function random() { seed = seed * 16807 % 2147483647; return seed / 2147483647 }
    }
  }

  function next() {
    if (n === 570) { Qt.quit(); return }
    if (n === 15) cries.pet()
    if (n === smileEnd) neri.happy = false
    if (n === 62) neri.dragging = true
    if (n >= 62 && n <= 146) {
      var phase = (n - 62) / 28 * Math.PI * 2, arc = neri.ramp(62, 72, n) * neri.ramp(146, 136, n)
      neri.placeX = arc * 9 * Math.sin(phase)
      neri.placeY = -arc * (1 + Math.sin(phase) ** 2)
    }
    if (n === 146) neri.dragging = false
    if (n === 177) neri.mood = "working"
    if (n === 324) neri.mood = "idle"
    if (n === 383) neri.awaiting = true
    if (n === 426) { neri.awaiting = false; neri.mood = "error" }
    if (n === 468) neri.mood = "idle"
    if (n === 494) neri.drowsy = true
    if (n === 510) neri.asleep = true

    // The same mood fades as MascotBase, independent of how long a grab takes.
    neri.wWork = Math.min(1, Math.max(0, Math.min(n - 177, 324 - n + 7.5) / 7.5))
    neri.wAsk = neri.ramp(383, 395, n) * neri.ramp(438, 426, n)
    neri.wError = neri.ramp(426, 441, n) * neri.ramp(483, 468, n)
    neri.wSleep = neri.ramp(510, 537, n)
    neri.t += 1 / 30
    var s = neri.s
    // Keep the slate with the frame. Some builds of qml suppress even console.warn.
    var slate = [String(n).padStart(4, "0"), neri.mouthO.toFixed(3), neri.bodyY.toFixed(3),
                 neri.flare.toFixed(3), neri.light.toFixed(3), neri.bodyTilt.toFixed(2), (s.now - s.enter).toFixed(3)].join(" ") + cue
    cue = ""
    shot.grabToImage(function(r) {
      if (!r.saveToFile(out + "/" + slate + ".jpg")) { Qt.exit(1); return }
      n++
      next()
    })
  }
  Timer { interval: 450; running: true; onTriggered: win.next() }
}
