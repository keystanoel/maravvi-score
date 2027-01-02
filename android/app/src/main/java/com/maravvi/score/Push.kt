package com.maravvi.score

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.maravvi.core.AppJson
import com.maravvi.core.Net
import com.maravvi.core.today
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import java.math.BigInteger
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.security.spec.PKCS8EncodedKeySpec
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Goal alerts. The server already sends standard Web Push messages; this app receives them itself, through the
 * Google Play services on the phone, and reads them with its own key (RFC 8291). No browser takes part.
 * On a phone without Play services the app checks the scores every 15 minutes instead.
 */
object Alerts {
    val KINDS = listOf("goal" to "Goals", "start" to "Kick-off and postponements", "end" to "Full time", "red" to "Red cards")
    private const val CHANNEL = "alerts"
    private const val GMS = "com.google.android.gms"
    private const val ENDPOINT = "https://fcm.googleapis.com/fcm/send/"
    private val p get() = Net.prefs

    val on get() = p.getBoolean("alerts", false)
    val all get() = p.getBoolean("alertsAll", false)
    val allPl get() = p.getBoolean("alertsAllPl", false)
    val kinds get() = p.getString("alertKinds", KINDS.joinToString(",") { it.first })!!.split(',').filter { it.isNotEmpty() }.toSet()
    /** True once Play services has given this app an address of its own. */
    val direct get() = p.getString("pushToken", null) != null

    fun hasPlay(ctx: Context) = runCatching { ctx.packageManager.getPackageInfo(GMS, 0); true }.getOrDefault(false)
    fun allowed(ctx: Context) = Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun turnOn(ctx: Context, all: Boolean, allPl: Boolean, kinds: Set<String>) {
        p.edit().putBoolean("alerts", true).putBoolean("alertsAll", all).putBoolean("alertsAllPl", allPl).putString("alertKinds", kinds.joinToString(",")).apply()
        sync(ctx)
    }

    fun turnOff(ctx: Context) {
        val token = p.getString("pushToken", null)
        p.edit().putBoolean("alerts", false).remove("pushToken").remove("pushSaved").apply()
        val w = WorkManager.getInstance(ctx)
        w.cancelUniqueWork("scores"); w.cancelUniqueWork("sync")
        if (token != null) w.enqueue(OneTimeWorkRequestBuilder<OffWork>().setConstraints(online()).setInputData(androidx.work.workDataOf("endpoint" to ENDPOINT + token)).build())
    }

    private fun online() = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    /** Tell the server what this phone wants to hear about. Safe to call again and again. */
    fun sync(ctx: Context) {
        if (!on) return
        val w = WorkManager.getInstance(ctx)
        w.enqueueUniqueWork("sync", ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<SyncWork>().setConstraints(online()).build())
        if (direct) w.cancelUniqueWork("scores")
        else w.enqueueUniquePeriodicWork("scores", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<ScoresWork>(15, TimeUnit.MINUTES).setConstraints(online()).build())
    }

    internal fun ask(ctx: Context, vapid: String) {
        val id = p.getString("pushId", null) ?: BigInteger(80, SecureRandom()).toString(36).also { p.edit().putString("pushId", it).apply() }
        ctx.sendBroadcast(Intent("com.google.iid.TOKEN_REQUEST").setPackage(GMS).apply {
            putExtra("scope", "GCM"); putExtra("sender", vapid)
            putExtra("subscription", vapid); putExtra("X-subscription", vapid)
            putExtra("subtype", "wp:$id"); putExtra("X-subtype", "wp:$id")
            putExtra("kid", "0:$id")
            putExtra("app", PendingIntent.getBroadcast(ctx, 0, Intent(), PendingIntent.FLAG_IMMUTABLE))
        })
    }

    internal fun gotToken(ctx: Context, answer: String) {
        val parts = answer.split(":", limit = 3)
        if (parts.size != 3 || parts[1] != p.getString("pushId", null) || !on) return
        p.edit().putString("pushToken", parts[2]).putLong("pushAt", System.currentTimeMillis()).apply()
        sync(ctx)
    }

    /** What the server needs to reach this phone and lock the message so that only this phone can read it. */
    internal suspend fun send() {
        val token = p.getString("pushToken", null) ?: return
        val keys = PushKeys.load()
        val body = buildJsonObject {
            putJsonObject("sub") { put("endpoint", ENDPOINT + token); putJsonObject("keys") { put("p256dh", keys.publicText); put("auth", keys.authText) } }
            putJsonArray("clubs") { Mine.clubs.forEach { add(it) } }
            put("all", all); put("allPl", allPl)
            putJsonArray("kinds") { kinds.forEach { add(it) } }
        }
        Net.post("/alerts", body)
        p.edit().putBoolean("pushSaved", true).apply()
    }

    fun channel(ctx: Context) {
        val c = NotificationChannel(CHANNEL, "Goal alerts", NotificationManager.IMPORTANCE_HIGH).apply { description = "Goals, kick-off, full time and red cards" }
        ctx.getSystemService(NotificationManager::class.java).createNotificationChannel(c)
    }

    fun show(ctx: Context, m: PushMessage) {
        if (!allowed(ctx)) return
        channel(ctx)
        val open = Intent(ctx, MainActivity::class.java).setAction(Intent.ACTION_VIEW).putExtra("route", (m.url ?: "/").substringBefore('?').trim('/')).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val tag = m.tag ?: m.title
        val n = NotificationCompat.Builder(ctx, CHANNEL).setSmallIcon(R.drawable.ic_notification).setColor(0xFF0E4D4A.toInt()).setContentTitle(m.title).setContentText(m.body.lineSequence().firstOrNull())
            .setStyle(NotificationCompat.BigTextStyle().bigText(m.body)).setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(ctx, tag.hashCode(), open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)).build()
        ctx.getSystemService(NotificationManager::class.java).notify(tag, 1, n)
    }
}

@Serializable data class PushMessage(val title: String = "Maravvi Score", val body: String = "", val url: String? = null, val tag: String? = null)

/** This phone's own key pair for reading alerts. */
class PushKeys(private val private: ECPrivateKey, private val point: ByteArray, private val auth: ByteArray) {
    val publicText get() = b64(point)
    val authText get() = b64(auth)

    /** Opens an aes128gcm message (RFC 8188 and 8291). */
    fun open(msg: ByteArray): ByteArray {
        val salt = msg.copyOfRange(0, 16)
        val idLen = msg[20].toInt() and 0xff
        val theirs = msg.copyOfRange(21, 21 + idLen)
        val sealed = msg.copyOfRange(21 + idLen, msg.size)
        val f = KeyFactory.getInstance("EC")
        val pub = f.generatePublic(ECPublicKeySpec(ECPoint(BigInteger(1, theirs.copyOfRange(1, 33)), BigInteger(1, theirs.copyOfRange(33, 65))), private.params))
        val secret = KeyAgreement.getInstance("ECDH").run { init(private); doPhase(pub, true); generateSecret() }
        val ikm = hkdf(auth, secret, "WebPush: info\u0000".toByteArray() + point + theirs, 32)
        val key = hkdf(salt, ikm, "Content-Encoding: aes128gcm\u0000".toByteArray(), 16)
        val nonce = hkdf(salt, ikm, "Content-Encoding: nonce\u0000".toByteArray(), 12)
        val plain = Cipher.getInstance("AES/GCM/NoPadding").run { init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce)); doFinal(sealed) }
        var end = plain.size - 1
        while (end >= 0 && plain[end] == 0.toByte()) end--
        require(end >= 0 && plain[end] == 2.toByte()) { "unexpected padding" }
        return plain.copyOfRange(0, end)
    }

    companion object {
        private fun b64(b: ByteArray) = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
        private fun un(s: String) = Base64.decode(s, Base64.URL_SAFE)
        private fun hmac(key: ByteArray, data: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal(data) }
        private fun hkdf(salt: ByteArray, ikm: ByteArray, info: ByteArray, n: Int) = hmac(hmac(salt, ikm), info + 1).copyOf(n)
        private fun fixed(v: BigInteger) = v.toByteArray().let { b -> ByteArray(32).also { o -> val k = minOf(32, b.size); b.copyInto(o, 32 - k, b.size - k) } }

        @Synchronized fun load(): PushKeys {
            val p = Net.prefs
            val saved = p.getString("pushKeys", null)?.split('.')
            if (saved?.size == 3) return PushKeys(KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(un(saved[0]))) as ECPrivateKey, un(saved[1]), un(saved[2]))
            val pair = KeyPairGenerator.getInstance("EC").run { initialize(ECGenParameterSpec("secp256r1")); generateKeyPair() }
            val w = (pair.public as ECPublicKey).w
            val point = byteArrayOf(4) + fixed(w.affineX) + fixed(w.affineY)
            val auth = ByteArray(16).also { SecureRandom().nextBytes(it) }
            p.edit().putString("pushKeys", listOf(pair.private.encoded, point, auth).joinToString(".") { b64(it) }).commit()
            return PushKeys(pair.private as ECPrivateKey, point, auth)
        }
    }
}

/** Play services answers here: first with this app's address, then with every alert. */
class PushReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        Net.init(ctx.applicationContext, BuildConfig.SERVER); Mine.load()
        when (i.action) {
            "com.google.android.c2dm.intent.REGISTRATION" -> i.getStringExtra("registration_id")?.let { Alerts.gotToken(ctx.applicationContext, it) } ?: Log.w("alerts", "No address from Play services: ${i.getStringExtra("error")}")
            "com.google.android.c2dm.intent.RECEIVE" -> {
                if (!Alerts.on || i.getStringExtra("subtype") != "wp:${Net.prefs.getString("pushId", null)}") return
                val raw = i.getByteArrayExtra("rawData") ?: return
                runCatching { AppJson.decodeFromString<PushMessage>(PushKeys.load().open(raw).decodeToString()) }
                    .onSuccess { Alerts.show(ctx.applicationContext, it) }.onFailure { Log.w("alerts", "Could not read an alert", it) }
            }
        }
    }
}

class SyncWork(ctx: Context, w: WorkerParameters) : CoroutineWorker(ctx, w) {
    override suspend fun doWork(): Result = try {
        Net.init(applicationContext, BuildConfig.SERVER); Mine.load()
        val key = Net.fetch<PushKey>("/alerts/key").key
        val p = Net.prefs
        // A new server key means a new address; also renew the address once a week
        val old = key != p.getString("pushKey", null) || System.currentTimeMillis() - p.getLong("pushAt", 0) > 7 * 864e5
        if (Alerts.hasPlay(applicationContext) && (old || !Alerts.direct)) { p.edit().putString("pushKey", key).apply(); Alerts.ask(applicationContext, key) }
        Alerts.send()
        Result.success()
    } catch (e: com.maravvi.core.ApiError) { if (runAttemptCount < 5) Result.retry() else Result.failure() }
}

class OffWork(ctx: Context, w: WorkerParameters) : CoroutineWorker(ctx, w) {
    override suspend fun doWork(): Result = try {
        Net.init(applicationContext, BuildConfig.SERVER)
        Net.post("/alerts/off", buildJsonObject { put("endpoint", inputData.getString("endpoint")) }); Result.success()
    } catch (e: com.maravvi.core.ApiError) { if (runAttemptCount < 5) Result.retry() else Result.failure() }
}

/** For phones without Play services: compare the scores with the last check. */
class ScoresWork(ctx: Context, w: WorkerParameters) : CoroutineWorker(ctx, w) {
    override suspend fun doWork(): Result = try {
        Net.init(applicationContext, BuildConfig.SERVER); Mine.load()
        if (Alerts.on && !Alerts.direct) {
            val mw = Net.fetch<Home>("/home")
            val pl = if (Alerts.allPl || Mine.clubs.any(::isPl)) runCatching { Net.fetch<Home>("/pl/home") }.getOrNull() else null
            val seen = Net.prefs.getString("seen", "")!!.split(';').filter { it.isNotEmpty() }.associate { s -> s.split(',').let { it[0].toInt() to it.drop(1) } }
            val near = (mw.matches + pl?.matches.orEmpty()).filter { it.day in today().minusDays(1)..today() }
            for (m in near) if ((if (isPl(m.id)) Alerts.allPl else Alerts.all) || m.home in Mine.clubs || m.away in Mine.clubs) seen[m.id]?.let { was -> news(if (isPl(m.id)) pl!! else mw, m, was)?.let { Alerts.show(applicationContext, it) } }
            Net.prefs.edit().putString("seen", near.joinToString(";") { "${it.id},${it.started},${it.finished},${it.hs ?: 0},${it.`as` ?: 0}" }).apply()
        }
        Result.success()
    } catch (e: com.maravvi.core.ApiError) { Result.success() }

    private fun news(h: Home, m: Match, was: List<String>): PushMessage? {
        val a = h.club(m.home).name; val b = h.club(m.away).name; val line = "$a ${m.hs ?: 0}–${m.`as` ?: 0} $b"
        val up = (m.hs ?: 0) > was[2].toInt(); val up2 = (m.`as` ?: 0) > was[3].toInt()
        fun msg(kind: String, title: String, body: String) = if (kind in Alerts.kinds) PushMessage(title, body, "/match/${m.id}", "m${m.id}-$kind-${m.hs}-${m.`as`}") else null
        return when {
            m.finished && was[1] == "false" -> msg("end", "Full time", line)
            up || up2 -> msg("goal", if (up && up2) "Goals!" else "Goal! ${if (up) a else b}", line)
            m.live && was[0] == "false" -> msg("start", "Kick-off", "$a v $b")
            else -> null
        }
    }
}
