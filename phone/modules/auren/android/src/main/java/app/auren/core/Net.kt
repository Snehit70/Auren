package app.auren.core

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import java.net.ConnectException
import java.net.Inet4Address
import java.security.cert.CertificateException
import java.util.Locale
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLPeerUnverifiedException

/** Why an address didn't work. [IDENTITY]: something answered, but it isn't the paired PC. */
enum class Miss { SILENT, REFUSED, IDENTITY, OTHER }

/** The phone's side of the network: which Wi-Fi it is on, and clients that trust one PC's certificate. */
class Net(private val app: Context) {
    /** One of this phone's Wi-Fi (or Ethernet) IPv4 addresses, its prefix length and the network it is on. */
    class Lan(val ip: String, val prefix: Int, val net: Network)

    private val cm = app.getSystemService(ConnectivityManager::class.java)
    private val plain: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .pingInterval(15, TimeUnit.SECONDS)
        .build()
    private val clients = HashMap<Pair<String, Network?>, OkHttpClient>()

    /**
     * A client that trusts the one certificate [fp] names, and nothing else. With [net] its sockets go out over
     * that network (the Wi-Fi the PC's LAN address is on), not the default one, which may be mobile data when
     * the Wi-Fi has no internet. Each network gets its own connection pool: OkHttp's pool doesn't tell them apart.
     */
    @Synchronized
    fun client(fp: String, net: Network? = null): OkHttpClient {
        clients[fp to net]?.let { return it }
        if (clients.size >= 4) clients.clear()          // an old pairing or a Wi-Fi that is gone
        val trust = PinnedTrust(fp)
        val b = plain.newBuilder().sslSocketFactory(trust.socketFactory(), trust).hostnameVerifier(PinnedTrust.ANY_HOST)
        if (net != null) b.socketFactory(net.socketFactory).connectionPool(ConnectionPool())
        return b.build().also { clients[fp to net] = it }
    }

    /** The network to reach [host] over: the Wi-Fi it is on, for a LAN address; the default one otherwise. */
    fun netOf(host: String, lans: List<Lan>): Network? =
        if (isPrivateLan(host)) lans.firstOrNull { onSubnet(host, it.ip, it.prefix) }?.net else null

    /** This phone's own Wi-Fi (or Ethernet) addresses: which LANs it is on. */
    fun wifi(): List<Lan> = try {
        @Suppress("DEPRECATION")
        cm.allNetworks.flatMap { n ->
            val caps = cm.getNetworkCapabilities(n)
            val local = caps != null && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))
            if (!local) emptyList()
            else cm.getLinkProperties(n)?.linkAddresses.orEmpty()
                .filter { it.address is Inet4Address }
                .map { Lan(it.address.hostAddress.orEmpty(), it.prefixLength, n) }
        }
    } catch (e: Exception) {
        emptyList()
    }

    /** Whether there is any network at all to try. */
    fun online(): Boolean = try { cm.activeNetwork != null || wifi().isNotEmpty() } catch (e: Exception) { true }

    /** Call [changed] whenever the default network comes or goes, from any thread. */
    fun watch(changed: () -> Unit) {
        runCatching {
            cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) = changed()
                override fun onLost(network: Network) = changed()
            })
        }
    }

    companion object {
        /** What the failure of one address means. [code]: the HTTP status, when something did answer. */
        fun miss(t: Throwable, code: Int? = null): Miss {
            var c: Throwable? = t
            while (c != null) {
                if (c is CertificateException || c is SSLPeerUnverifiedException) return Miss.IDENTITY
                c = c.cause.takeIf { it !== c }
            }
            if (code != null) return Miss.OTHER
            val msg = t.message.orEmpty()
            if (t is ConnectException && ("ECONNREFUSED" in msg || "refused" in msg.lowercase(Locale.ROOT))) return Miss.REFUSED
            return Miss.SILENT
        }

        /** The certificate that answered, in [PinnedTrust]'s message, for "See details". */
        fun got(t: Throwable): String {
            var c: Throwable? = t
            while (c != null) {
                Regex("[0-9a-f]{64}").find(c.message.orEmpty())?.let { return it.value }
                c = c.cause.takeIf { it !== c }
            }
            return ""
        }

        /**
         * One word for a round in which every address failed. Something that isn't the PC outranks the rest;
         * "refused" only when every address that answered at all refused.
         */
        fun round(misses: List<Miss>): String = when {
            Miss.IDENTITY in misses -> "identity"
            misses.any { it == Miss.REFUSED } && misses.none { it == Miss.OTHER } -> "refused"
            else -> "unreachable"
        }

        fun deviceName(): String {
            val m = Build.MODEL.orEmpty()
            val by = Build.MANUFACTURER.orEmpty()
            return if (m.startsWith(by, ignoreCase = true)) m else "${by.replaceFirstChar { it.uppercase() }} $m"
        }
    }
}
