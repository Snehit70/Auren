package app.auren.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class BookTest {
    @get:Rule val tmp = TemporaryFolder()
    private val file get() = File(tmp.root, "requests.jsonl")
    private fun entry(id: String, at: Long = id.hashCode().toLong(), how: String = "done") = Entry(id, "ask $id", at, how = how)
    private fun again() = Book(file).apply { load() }

    @Test
    fun `the last word on a request survives a restart`() {
        val book = Book(file)
        book.put(entry("a", 1, "sending"))
        book.put(entry("b", 2))
        book.flush()!!()
        book.put(book["a"]!!.copy(how = "done", reply = "It's noon.", began = false, files = listOf(4L)))
        book.drop("b")
        book.flush()!!()
        assertNull(book.flush())                                // nothing new to write
        val e = again().all.single()
        assertEquals("done", e.how)
        assertEquals("It's noon.", e.reply)
        assertEquals(false, e.began)
        assertEquals(listOf(4L), e.files)
    }

    @Test
    fun `a line cut short by a crash is dropped, not joined to the next one`() {
        file.writeText(entry("a", 1).toJson().toString() + "\n{\"id\":\"b\",\"te")
        val book = again()
        assertEquals(listOf("a"), book.all.map { it.id })
        book.put(entry("c", 3))
        book.flush()!!()
        assertEquals(listOf("a", "c"), again().all.map { it.id })
    }

    @Test
    fun `with history off nothing is left on the phone`() {
        val book = Book(file)
        book.put(entry("a"))
        book.flush()!!()
        assertTrue(file.exists())
        book.keep = false
        book.flush()!!()
        assertFalse(file.exists())
        book.put(entry("b"))
        assertNull(book.flush())
        assertEquals(listOf("a", "b"), book.all.map { it.id })  // still there while the app runs
    }

    @Test
    fun `pages go back from the end`() {
        val book = Book(file, cap = 5)
        for (i in 1..7) book.put(entry("r$i", i.toLong()))
        assertEquals(listOf("r3", "r4", "r5", "r6", "r7"), book.all.map { it.id })   // the oldest go first
        assertEquals(listOf("r6", "r7"), book.page(null, 2).map { it.id })
        assertEquals(listOf("r4", "r5"), book.page("r6", 2).map { it.id })
        assertTrue(book.page("r3", 2).isEmpty())
    }
}

class OutcomesTest {
    private val sent = Entry("r1", "do it", 1, how = "checking", run = "k1")
    private fun fate(how: String, began: Boolean? = null, text: String = "", steps: String = "") = Fate(how, began, text, steps)

    @Test
    fun `never arrived is only sure within one run of Auren`() {
        assertEquals("notsent", Outcomes.settle(sent, fate("never"), "k1").how)
        assertEquals("unsure", Outcomes.settle(sent, fate("never"), "k2").how)
        assertEquals("unsure", Outcomes.settle(sent.copy(run = ""), fate("never"), "k2").how)
        assertEquals("unsure", Outcomes.settle(sent.copy(how = "stopping"), fate("never"), "k1").how)
    }

    @Test
    fun `still running, and done with its reply gone`() {
        assertEquals("sent", Outcomes.settle(sent, fate("running"), "k1").how)
        assertEquals("stopping", Outcomes.settle(sent.copy(how = "stopping"), fate("running"), "k1").how)
        assertEquals("lost", Outcomes.settle(sent, fate("done", true), "k1").how)
        assertEquals("done", Outcomes.settle(sent.copy(reply = "Ok."), fate("done", true), "k1").how)
    }

    @Test
    fun `how it ended`() {
        assertEquals("stopped", Outcomes.finish(sent, fate("stopped", true)).how)
        val failed = Outcomes.finish(sent, fate("failed", false, "Claude isn't signed in."))
        assertEquals("Claude isn't signed in.", failed.why)
        assertEquals(false, failed.began)
        // An older PC doesn't say: a reply is a reply, no more.
        assertEquals("replied", Outcomes.finish(sent.copy(reply = "Ok."), fate("unknown")).how)
        assertEquals("ended", Outcomes.finish(sent, fate("unknown")).how)
        val no = sent.copy(asks = listOf(Answered("a", "Delete it?", "no", "phone", 2)))
        assertEquals("no", Outcomes.finish(no, fate("done", false)).how)
    }

    @Test
    fun `steps before and after a question make one list`() {
        val all = Outcomes.joinSteps("""[{"tool":"a","at":1},{"tool":"b","at":2}]""", """[{"tool":"b","at":2},{"tool":"c","at":3}]""")
        val rows = org.json.JSONArray(all)
        assertEquals("a1 b2 c3", (0 until rows.length()).joinToString(" ") { rows.getJSONObject(it).run { getString("tool") + getInt("at") } })
        assertEquals("""[{"at":1}]""", Outcomes.joinSteps("", """[{"at":1}]"""))
    }

    @Test
    fun `only a bare yes or no is held back`() {
        for (s in listOf("Yes.", "yes, do it", "OK", "no thanks!", "Theek hai")) assertTrue(s, bareAnswer(s))
        for (s in listOf("yes and open Mail", "no, use the other file", "okay Google", "")) assertFalse(s, bareAnswer(s))
    }
}
