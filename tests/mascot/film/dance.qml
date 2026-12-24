import QtQuick
import QtQuick.Window
import "../../../mascot/mascots/neri"

// Draws one of Neri's dances frame by frame, the way shell.qml moves her over a 1920x1080 screen: every frame of the
// screen, and every third frame her alone, enlarged. Run: qml dance.qml -- <folder to save the pictures in> <which routine: 0 or 1>
Window {
  id: win
  width: 1920; height: 1080
  visible: true
  color: "#1b1e2b"

  readonly property var args: Qt.application.arguments
  readonly property string out: args[args.length - 2]
  readonly property int routine: Number(args[args.length - 1])
  readonly property int fps: 30
  readonly property int before: 30              // frames of standing still first
  readonly property int last: before + fps * 22
  property int n: 0
  property real homeX: width - neri.implicitWidth - 40
  property real homeY: height - neri.implicitHeight - 60

  Item {
    id: screenItem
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
      u: 6
      x: win.homeX; y: win.homeY
      placeX: x / u; placeY: y / u
      sleepAnimation: false
      function tick(dt) {}                      // the clock is ours: every frame takes the same time
      function frame(dt) {
        if (dancing || dw > 0) danceOn(dt)
        t += dt
      }
    }
  }

  function save(result, name) { if (!result.saveToFile(out + "/" + name)) { console.error("not saved: " + name); Qt.exit(1) } }
  function next() {
    if (n >= last) { console.log("frames: " + n + ", danceT " + neri.danceT + ", dw " + neri.dw); Qt.exit(neri.dancing ? 1 : 0); return }
    if (n === before) neri.upNext = routine
    if (n === before && !neri.dance()) { console.error("she won't dance"); Qt.exit(1); return }
    neri.frame(1 / fps)
    if (neri.dancing) {
      var p = neri.dancePlace(), w = width - neri.implicitWidth, h = height - neri.implicitHeight
      neri.x = homeX + (w * (homeX > w / 2 ? 1 - p.x : p.x) - homeX) * p.away
      neri.y = homeY + (h * p.y - homeY) * p.away
    }
    var name = String(n).padStart(4, "0")
    screenItem.grabToImage(function(r) {
      save(r, "screen-" + name + ".jpg")
      var close = n >= before && (n - before) % 3 === 0
      n++
      if (!close) { next(); return }
      neri.grabToImage(function(r2) { save(r2, "close-" + name + ".png"); next() }, Qt.size(neri.width * 2, neri.height * 2))
    })
  }
  Timer { interval: 1500; running: true; onTriggered: win.next() }
}
