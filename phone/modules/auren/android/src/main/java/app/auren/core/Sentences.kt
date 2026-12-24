package app.auren.core

/** A piece of a reply to read in one go: where it is in the reply, and the words to say. */
data class Piece(val from: Int, val to: Int, val say: String)

/**
 * A reply cut into sentences for reading aloud, with Markdown's marks left out of what is said. The app marks
 * the piece being read by its place in the reply, and Pause goes on from the start of one.
 */
object Sentences {
    fun split(text: String): List<Piece> {
        val out = mutableListOf<Piece>()
        var at = 0
        var code = false
        for (line in text.split('\n')) {
            val start = at
            at += line.length + 1
            if (line.trimStart().startsWith("```")) {
                code = !code
                continue
            }
            if (code || line.isBlank() || RULE.matches(line)) continue
            var from = start
            for (end in ends(line)) {
                add(out, text, from, start + end)
                from = start + end
            }
            add(out, text, from, start + line.length)
        }
        return out
    }

    private fun add(out: MutableList<Piece>, text: String, from: Int, to: Int) {
        var a = from
        var b = to
        while (a < b && text[a].isWhitespace()) a++
        while (b > a && text[b - 1].isWhitespace()) b--
        if (a >= b) return
        val say = plain(text.substring(a, b))
        if (say.none { it.isLetterOrDigit() }) return
        val last = out.lastOrNull()
        // A word or two alone sounds chopped: it joins the one before it on the same line.
        if (last != null && (say.length < SHORT || last.say.length < SHORT) && '\n' !in text.substring(last.to, a)) {
            out[out.size - 1] = Piece(last.from, b, last.say + " " + say)
        } else out += Piece(a, b, say)
    }

    /** Where sentences end in [line]: after . ! ? or … and any closing quotes, when a new one starts. */
    private fun ends(line: String): List<Int> = END.findAll(line).map { it.range.last + 1 }.filter { i ->
        val before = line.substring(0, i).trimEnd()
        val word = before.trimEnd('.', ')', '"', '”', '\'', '’').substringAfterLast(' ').lowercase()
        i < line.length && !(before.endsWith(".") && (word in SHORTENED || word.length == 1 || (word.all(Char::isDigit) && before.length <= 4)))
    }.toList()

    fun plain(s: String): String = s
        .replace(LINK) { it.groupValues[1] }
        .replace(URL, "a link")
        .replace(START, "")
        .replace("**", "").replace("__", "").replace("`", "")
        .replace(STAR) { it.groupValues[1] }
        .replace(CELL, ", ").trim(' ', ',')
        .replace(Regex("\\s+"), " ")

    private val END = Regex("""[.!?…।]+["'”’)\]*_]*\s+(?=[^\s.,;:])""")
    private val LINK = Regex("""!?\[([^\]]*)]\([^)]*\)""")
    private val URL = Regex("""https?://\S+""")
    private val START = Regex("""^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]]\s+)?|>\s?|\d+[.)]\s+)""")
    private val STAR = Regex("""(?<![\w*])\*([^*\n]+)\*(?![\w*])""")
    private val CELL = Regex("""\s*\|\s*""")
    private val RULE = Regex("""\s*(?:[-*_|:]\s*){3,}""")
    private val SHORTENED = setOf("mr", "mrs", "ms", "dr", "st", "vs", "etc", "e.g", "i.e", "no", "approx", "inc", "ltd", "a.m", "p.m")
    private const val SHORT = 16
}
