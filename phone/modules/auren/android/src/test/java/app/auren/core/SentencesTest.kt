package app.auren.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SentencesTest {
    private fun said(text: String) = Sentences.split(text).map { it.say }

    @Test
    fun `a reply is cut at sentence ends, and each piece points at its place in the reply`() {
        val text = "The report is ready for you. I moved the old one to Archive! Shall I send it to the team?"
        val pieces = Sentences.split(text)
        assertEquals(listOf("The report is ready for you.", "I moved the old one to Archive!", "Shall I send it to the team?"),
            pieces.map { text.substring(it.from, it.to) })
    }

    @Test
    fun `short words join their neighbour, and shortened words don't end a sentence`() {
        assertEquals(listOf("Done. The report is on your desk."), said("Done. The report is on your desk."))
        assertEquals(listOf("Dr. Rao moved the meeting to Friday."), said("Dr. Rao moved the meeting to Friday."))
    }

    @Test
    fun `markdown's marks are not read out, and code isn't read at all`() {
        assertEquals(listOf("Your files are here", "Open the big report first"), said("## Your files are here\n- Open the **big** report first"))
        assertEquals(listOf("Run this in a terminal:"), said("Run this in a terminal:\n```\nrm -rf build\n```"))
        assertEquals(listOf("See the release page for more."), said("See [the release page](https://x.org/a) for more."))
        assertTrue(said("---\n\n***").isEmpty())
    }
}
