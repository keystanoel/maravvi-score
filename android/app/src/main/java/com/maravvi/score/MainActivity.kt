package com.maravvi.score

import android.app.Application
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.Image
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.maravvi.core.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Request
import okhttp3.Response
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume

class ScoreApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Net.init(this, BuildConfig.SERVER); Mine.load(); Alerts.channel(this)
    }
}

class MainActivity : ComponentActivity() {
    private var asked by mutableStateOf<String?>(null)

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        enableEdgeToEdge(SystemBarStyle.dark(Color.Transparent.toArgb()))
        val first = if (state == null) route(intent) else null
        if (state == null) Alerts.sync(this)
        setContent { ScoreRoot(first ?: Nav.HOME, asked) { asked = null } }
    }

    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); asked = route(i) }

    /** Shortcuts, alerts and shared links (score.maravvi.com/match/36) all open the page they name. */
    private fun route(i: Intent?): String? = i?.getStringExtra("route") ?: i?.data?.takeIf { it.host == "score.maravvi.com" }?.path?.trim('/')
}

val LightScore = Palette(
    bg = Color(0xFFEEF2F1), card = Color.White, card2 = Color(0xFFF4F7F6), ink = Color(0xFF12211F), soft = Color(0xFF566865), line = Color(0xFFDBE3E1), link = Color(0xFF0C625D),
    brand = Color(0xFF0E4D4A), board = Color(0xFF0B3B39), main = Color(0xFFF5A623), onMain = Color(0xFF2B1C00), chipOn = Color(0xFF0E4D4A), onChip = Color.White, live = Color(0xFF9A5B00), tint = Color(0xFFFDF3DF),
    win = Color(0xFF15803D), draw = Color(0xFF64748B), loss = Color(0xFFB91C1C), home = Color(0xFF0C7A73), away = Color(0xFFD97706), up = Color(0xFF15803D), down = Color(0xFFB91C1C), nav = Color.White, navOn = Color(0xFF0C625D), dark = false,
)
val DarkScore = LightScore.copy(
    bg = Color(0xFF0A1615), card = Color(0xFF12211F), card2 = Color(0xFF182B28), ink = Color(0xFFE8EFED), soft = Color(0xFF9BAFAB), line = Color(0xFF223633), link = Color(0xFF6FCFC5), board = Color(0xFF06302E), live = Color(0xFFF5B84A), tint = Color(0xFF2A2413),
    chipOn = Color(0xFF14716C), home = Color(0xFF3FB8AD), away = Color(0xFFF5A623), up = Color(0xFF6FD08C), down = Color(0xFFFF8F85), nav = Color(0xFF12211F), navOn = Color(0xFF6FCFC5), dark = true,
)
val Barlow = FontFamily(Font(R.font.barlow_semibold, FontWeight.SemiBold), Font(R.font.barlow_bold, FontWeight.Bold))

/** The season as last sent by the server; every page reads from it. */
val LocalHome = staticCompositionLocalOf<Res<Home>> { error("no home") }
/** The Premier League, empty while the server does not offer it. */
val LocalPl = staticCompositionLocalOf<Res<Home>> { error("no league") }
/** Goes up each time the server says something changed. */
val LocalTick = staticCompositionLocalOf { 0 }

@Composable
fun ScoreRoot(first: String, asked: String? = null, onAsked: () -> Unit = {}) {
    CoreTheme(if (isSystemInDarkTheme()) DarkScore else LightScore, Barlow) {
        val n = rememberNav(first)
        var tick by remember { mutableIntStateOf(0) }
        LaunchedEffect(asked) { if (asked != null) { n.go(asked); onAsked() } }
        Live { tick++ }
        val home = rememberRes<Home>("/home", tick); val pl = rememberRes<Home>("/pl/home", tick)
        CompositionLocalProvider(LocalNav provides n, LocalHome provides home, LocalPl provides pl, LocalTick provides tick) {
            val root = n.now.substringBefore('/')
            val tab = when (root) { "match", "" -> ""; "table" -> "table"; "stats", "player" -> "stats"; "clubs", "club" -> "clubs"; "fantasy" -> "fantasy"; else -> "-" }
            Column(Modifier.fillMaxSize().background(pal.bg)) {
                val top = n.stack.size > 1 && root !in setOf("", "table", "stats", "clubs", "fantasy")
                TopBar(when (root) { "match" -> "Match"; "player" -> "Player"; "club" -> "Club"; "alerts" -> "Goal alerts"; else -> "Maravvi Score" }, if (top) "" else if (root != "fantasy" && showsPl(emptyList())) "English Premier League" else "FDH Bank Premiership", top, { Image(painterResource(R.drawable.logo), null, Modifier.size(34.dp)) }) {
                    if (root != "alerts") IconButton({ n.go("alerts") }) { Icon(Icons.bell, "Goal alerts") }
                }
                Box(Modifier.weight(1f).windowInsetsPadding(WindowInsets.displayCutout.union(WindowInsets.navigationBars).only(WindowInsetsSides.Horizontal))) { Pages(n) { a -> ScorePage(a) } }
                BottomBar(listOf(BarItem("", "Matches", Icons.matches), BarItem("table", "Table", Icons.table), BarItem("stats", "Stats", Icons.stats), BarItem("clubs", "Clubs", Icons.clubs), BarItem("fantasy", "Fantasy", Icons.cup)), tab) { n.tab(it) }
            }
        }
    }
}

/** The page's own id decides the league; the main pages follow the person's choice. */
@Composable
private fun showsPl(a: List<String>): Boolean {
    val id = a.getOrNull(1)?.toIntOrNull()
    return if (id != null) isPl(id) else Mine.league == "pl" && !LocalPl.current.data?.matches.isNullOrEmpty()
}

@Composable
fun ScorePage(a: List<String>) {
    val pl = a[0] != "alerts" && a[0] != "fantasy" && showsPl(a)
    CompositionLocalProvider(LocalHome provides if (pl) LocalPl.current else LocalHome.current) { OnePage(a) }
}

@Composable
private fun OnePage(a: List<String>) {
    val id = a.getOrNull(1)?.toIntOrNull()
    when (a[0]) {
        "table" -> TablePage()
        "stats" -> StatsPage()
        "clubs" -> ClubsPage()
        "fantasy" -> FantasyPage()
        "alerts" -> AlertsPage()
        "match" -> if (id != null) MatchScreen(id) else MatchesPage()
        "club" -> if (id != null) ClubPage(id) else ClubsPage()
        "player" -> if (id != null) PlayerScreen(id) else StatsPage()
        else -> MatchesPage()
    }
}

/** Listens to the server while the app is on the screen, so a goal shows within seconds. */
@Composable
private fun Live(onChange: () -> Unit) {
    val owner = LocalLifecycleOwner.current
    val change by rememberUpdatedState(onChange)
    LaunchedEffect(owner) {
        var first = true
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            if (!first) change()
            first = false
            var wait = 3000L
            while (isActive) {
                val ok = listen { change() }
                wait = if (ok) 3000L else (wait * 2).coerceAtMost(60000)
                delay(wait)
                change()
            }
        }
    }
}

/** Stays connected until the line drops; true if the server was reached. */
private suspend fun listen(onChange: () -> Unit): Boolean {
    val call = Net.client.newBuilder().readTimeout(70, TimeUnit.SECONDS).callTimeout(0, TimeUnit.SECONDS).build()
        .newCall(Request.Builder().url("${Net.base}/api/live").header("Accept", "text/event-stream").build())
    val main = Handler(Looper.getMainLooper())
    return suspendCancellableCoroutine { c ->
        c.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (c.isActive) c.resume(false) }
            override fun onResponse(call: Call, response: Response) {
                runCatching { response.use { r -> val s = r.body.source(); while (r.isSuccessful) { val line = s.readUtf8Line() ?: break; if (line == "event: matches") main.post(onChange) } } }
                if (c.isActive) c.resume(response.isSuccessful)
            }
        })
    }
}
