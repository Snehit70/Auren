import QtQuick
import QtTest
import "../../mascot/mascots/common"

// When Neri makes a sound (Cries): never into an open microphone or over Auren, and seldom enough to live with.
Item {
  width: 200; height: 200

  Component { id: maker; Cries { on: true } }

  TestCase {
    name: "MascotCries"
    when: windowShown

    property var heard: []
    function make(props) {
      heard = []
      var c = createTemporaryObject(maker, parent, props || {})
      c.cry.connect((clip) => heard.push(clip))
      return c
    }
    function pass(c, seconds) { for (var i = 0; i < seconds * 10; i++) c.tick(0.1) }
    function kinds() { return heard.map((clip) => clip.replace(/-\d$/, "")) }

    function test_silent_while_the_microphone_is_open_or_auren_talks() {
      for (var props of [{ mood: "listening" }, { mood: "speaking" }, { talking: true }, { on: false }]) {
        var c = make(props)
        c.pet()
        c.dragging = true
        c.travel += 1000
        pass(c, 5)
        c.dragging = false
        compare(heard, [])
      }
    }
    function test_a_cry_is_cut_off_when_the_microphone_opens() {
      var c = make(), cuts = [0]
      c.hush.connect(() => cuts[0]++)
      c.pet()
      compare(heard, ["pet"])
      c.mood = "listening"
      compare(cuts[0], 1)
    }
    function test_she_mutters_now_and_then_while_working() {
      var c = make()
      c.mood = "thinking"
      c.mood = "working"
      pass(c, 3)
      compare(heard, [])
      pass(c, 57)
      verify(heard.length >= 3 && heard.length <= 6, heard.length + " in a minute")
      for (var i = 0; i < heard.length; i++) {
        verify(/^work-[123]$/.test(heard[i]), heard[i])
        verify(i === 0 || heard[i] !== heard[i - 1])
      }
      var before = heard.length
      pass(c, 240)
      verify(heard.length - before <= 10, "later " + (heard.length - before) + " in four minutes")
    }
    function test_done_only_after_real_work_that_was_not_stopped() {
      var c = make({ mood: "working" })
      pass(c, 1)
      c.mood = "idle"
      wait(20)
      compare(heard, [])
      c.mood = "thinking"
      c.mood = "working"
      pass(c, 3.5)
      c.mood = "speaking"
      c.mood = "idle"
      wait(20)
      compare(heard, ["done"])
      c.mood = "thinking"
      c.mood = "working"
      pass(c, 3.5)
      c.mood = "idle"
      c.stopped = true
      wait(20)
      compare(heard, ["done"])
    }
    function test_a_question_an_error_and_waking_up() {
      var c = make({ mood: "starting" })
      c.mood = "idle"
      wait(20)
      c.mood = "thinking"
      c.mood = "idle"
      c.awaiting = true
      wait(20)
      c.mood = "error"
      compare(heard, ["hello", "question", "oops"])
      c.awaiting = false
      c.mood = "idle"
      wait(20)
      c.awaiting = true                  // asked while already idle
      wait(20)
      compare(heard, ["hello", "question", "oops", "question"])
    }
    function test_a_request_from_a_phone_makes_no_noise_at_the_desk() {
      var c = make({ elsewhere: true })
      c.mood = "thinking"
      c.mood = "working"
      pass(c, 30)
      c.mood = "error"
      c.mood = "idle"
      wait(20)
      compare(heard, [])
    }
    function test_picked_up_carried_and_put_down() {
      var c = make()
      c.dragging = true
      pass(c, 5)                         // held still
      compare(heard, ["lift"])
      for (var i = 0; i < 80; i++) { c.travel += 60; c.tick(0.1) }
      c.dragging = false
      compare(heard[heard.length - 1], "drop")
      var rides = kinds().filter((k) => k === "carry").length
      verify(rides >= 2 && rides <= 4, rides + " in eight seconds")
    }
    function test_tickling_and_yawning() {
      var c = make()
      c.pet(); c.pet(); c.pet()
      compare(heard, ["pet", "pet", "giggle"])
      c.asleep = true
      c.asleep = false
      c.asleep = true
      compare(heard, ["pet", "pet", "giggle", "sleepy"])
    }
    function test_a_dance_starts_with_a_giggle_and_ends_proudly_unless_stopped() {
      var c = make()
      c.dancing = true
      c.dancing = false
      compare(heard, ["giggle"])
      c.dancing = true
      c.danced = true
      c.dancing = false
      compare(heard, ["giggle", "giggle", "done"])
    }
  }
}
