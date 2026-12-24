import QtQuick
import QtTest
import "../../mascot/mascots/common"

// The dance's clock and its way across the screen (MascotBase). Hosts put the mascot where dancePlace() says,
// so it has to begin and end at home and never leave the screen.
Item {
  width: 400; height: 400

  MascotBase { id: hops }
  MascotBase { id: own; ownDance: true }
  MascotBase { id: busy }
  MascotBase { id: path }
  MascotBase { id: two; ownDance: true; routines: 2 }

  TestCase {
    name: "MascotDance"
    when: windowShown

    function test_it_starts_only_when_idle_and_stops_for_anything_else() {
      busy.mood = "listening"
      verify(!busy.dance())
      busy.mood = "idle"
      verify(busy.dance())
      verify(busy.dancing && busy.lively)
      busy.awaiting = true
      verify(!busy.dancing)
      busy.awaiting = false
      verify(busy.dance())
      busy.dragging = true
      verify(!busy.dancing)
      busy.dragging = false
      tryCompare(busy, "dw", 0)
      verify(!busy.happy)
    }
    function test_it_smiles_through_it_unless_it_has_moves_of_its_own() {
      verify(hops.dance())
      verify(hops.happy)
      hops.stopDance()
      verify(!hops.happy)
      own.cheer()                       // it has just said "Watch this!"
      verify(own.dance())
      verify(!own.happy)
      own.stopDance()
    }
    function test_it_ends_by_itself() {
      verify(own.dance())
      for (var i = 0; i < 1100; i++) own.tick(0.02)
      verify(!own.dancing)
      compare(own.dw, 0)
      compare(own.hopA, 0)
    }
    function test_it_never_does_the_same_routine_twice_in_a_row() {
      two.upNext = 1
      for (var i = 0; i < 4; i++) {
        verify(two.dance())
        compare(two.routine, i % 2 ? 0 : 1)
        two.stopDance()
      }
      verify(own.dance())
      compare(own.routine, 0)           // it only knows one
      own.stopDance()
    }
    function test_the_way_begins_and_ends_at_home_and_stays_on_the_screen_data() {
      return [{ tag: "first", routine: 0, home: 34, across: 0.9 }, { tag: "second", routine: 1, home: 35, across: 0.5 }]
    }
    function test_the_way_begins_and_ends_at_home_and_stays_on_the_screen(data) {
      var before = null, far = 0
      path.routine = data.routine
      for (var b = 0; b <= path.danceBeats; b += 0.05) {
        path.danceT = b / 2
        var p = path.dancePlace()
        verify(p.away >= 0 && p.away <= 1 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1, "beat " + b)
        if (b < 4 || b > data.home) compare(p.away, 0)
        if (before) verify(Math.abs(p.x - before.x) < 0.02 && Math.abs(p.y - before.y) < 0.03 && Math.abs(p.away - before.away) < 0.04, "a leap at beat " + b)
        before = p
        far = Math.max(far, p.x * p.away)
      }
      verify(far > data.across)         // it does go places
      path.danceT = 0
    }
  }
}
