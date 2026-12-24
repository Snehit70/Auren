package app.auren.core

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.IOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.security.cert.CertificateException
import javax.net.ssl.SSLHandshakeException

class NetTest {
    @Test
    fun `what one address's failure means`() {
        assertEquals(Miss.SILENT, Net.miss(SocketTimeoutException("connect timed out")))
        assertEquals(Miss.REFUSED, Net.miss(ConnectException("failed to connect: ECONNREFUSED (Connection refused)")))
        assertEquals(Miss.SILENT, Net.miss(ConnectException("failed to connect: EHOSTUNREACH (No route to host)")))
        assertEquals(Miss.OTHER, Net.miss(IOException("bad gateway"), 502))
        val wrong = SSLHandshakeException("no").apply { initCause(CertificateException("got ${"a".repeat(64)}")) }
        assertEquals(Miss.IDENTITY, Net.miss(wrong))
        assertEquals("a".repeat(64), Net.got(wrong))
    }

    @Test
    fun `one word for a round in which nothing worked`() {
        assertEquals("unreachable", Net.round(listOf(Miss.SILENT, Miss.SILENT)))
        assertEquals("refused", Net.round(listOf(Miss.SILENT, Miss.REFUSED)))
        assertEquals("unreachable", Net.round(listOf(Miss.OTHER, Miss.REFUSED)))
        assertEquals("identity", Net.round(listOf(Miss.REFUSED, Miss.IDENTITY)))
    }
}
