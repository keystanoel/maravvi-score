package com.maravvi.score

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.maravvi.core.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** What a tab of the match page needs. */
private class Ctx(val h: Home, val m: Match, val d: MatchPage, val open: (Int) -> Unit) {
    val home get() = h.club(m.home); val away get() = h.club(m.away)
    val top get() = d.motm?.id
    val topName get() = if (d.motm?.final == true) "Man of the match" else "Top rated so far"
    fun name(id: Int?, name: String?) = d.p(id)?.name ?: name ?: ""
}

fun shortName(n: String) = n.split(' ').let { if (it.size > 1) it.drop(1).joinToString(" ") else n }
fun rateColor(r: Double) = Color(if (r >= 8) 0xFF0B6B5F else if (r >= 7) 0xFF2F7D32 else if (r >= 6) 0xFF8A6100 else 0xFFB03A2E)

@Composable
fun Rate(r: Double, size: Int = 15) = Box(Modifier.clip(RoundedCornerShape(5.dp)).background(rateColor(r)).widthIn(min = (size * 1.9f).dp).padding(horizontal = 5.dp, vertical = 3.dp), Alignment.Center) { H(f1(r), size.sp, color = Color.White) }

private val TABS = listOf("details" to "Details", "commentary" to "Commentary", "lineups" to "Line-ups", "stats" to "Statistics", "standings" to "Standings", "h2h" to "H2H", "media" to "Media")

@Composable
fun MatchScreen(id: Int) {
    val n = nav; val context = LocalContext.current; val tick = LocalTick.current
    val home = LocalHome.current; val res = rememberRes<MatchPage>("/match/$id", tick)
    val poll = rememberRes<Poll>("/poll/$id", tick)
    var tab by rememberSaveable { mutableStateOf("details") }; var panel by rememberSaveable { mutableStateOf<Int?>(null) }
    // Show the result the moment voting closes
    val closes = poll.data?.takeIf { it.state == "open" }?.closes
    LaunchedEffect(closes) { if (closes != null) { val wait = millis(closes) + 2000 - System.currentTimeMillis(); if (wait in 1..864_000_00L) { delay(wait); poll.reload() } } }
    DataPage(res, onPull = { poll.reload(); home.reload() }) { d ->
        val h = home.data ?: Home(); val m = h.matches.find { it.id == id } ?: d.match
        val c = Ctx(h, m, d) { panel = it }
        item { LateNote(h); SimNote(d.simulated); Board(c) }
        item {
            Row(Modifier.padding(vertical = 12.dp), Arrangement.spacedBy(8.dp)) {
                Btn("Share", Modifier.weight(1f), icon = Icons.share) {
                    val line = if (m.scored) "${c.home.name} ${m.hs ?: 0}–${m.`as` ?: 0} ${c.away.name} (${m.state()})" else "${c.home.name} v ${c.away.name}, ${fmt(m.kickoff, "EEE d MMM, HH:mm")}"
                    shareText(context, (if (d.simulated) "Simulated match: " else "") + "$line\n$SITE/match/$id")
                }
                if (!m.finished) Btn("Goal alerts", Modifier.weight(1f), main = true, icon = Icons.bell) { n.go("alerts") }
            }
        }
        item { Tabs(TABS, tab) { tab = it }; Spacer(Modifier.height(14.dp)) }
        item(key = tab) {
            Column {
                when (tab) {
                    "commentary" -> Commentary(c)
                    "lineups" -> LineupTab(c)
                    "stats" -> StatsTab(c)
                    "standings" -> { var by by rememberSaveable { mutableStateOf("all") }; Chips(listOf("all" to "All", "home" to "Home", "away" to "Away"), by) { by = it }; LeagueTable(h, when (by) { "home" -> h.tableHome; "away" -> h.tableAway; else -> h.table }, mark = setOf(m.home, m.away)) }
                    "h2h" -> H2h(c)
                    "media" -> MediaList(d.media, "News and highlights that name either club appear here.")
                    else -> DetailsTab(c, poll)
                }
            }
        }
    }
    // Outside the list: a list only draws the rows on the screen, and this must open from anywhere
    val d = res.data; val p = panel
    if (d != null && p != null && d.p(p) != null) {
        val h = home.data ?: Home()
        PlayerPanel(Ctx(h, h.matches.find { it.id == id } ?: d.match, d) { panel = it }, p, { panel = it }) { panel = null }
    }
}

@Composable
private fun Board(c: Ctx) {
    val m = c.m; val n = nav; val state = stateOf(m); val pale = Color(0xFFCFE1DE)
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(pal.board).padding(horizontal = 12.dp, vertical = 16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text("Gameweek ${m.gw} · ${fmt(m.kickoff, "EEE d MMM, HH:mm")}", color = Color(0xFFB9CFCB), fontSize = 13.sp)
        if (m.venue != null) Text(m.venue, color = Color(0xFFB9CFCB), fontSize = 13.sp)
        Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            listOf(c.home, null, c.away).forEach { k ->
                if (k == null) Column(Modifier.padding(horizontal = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    if (m.scored) Tiles(m, 46, Color(0xFF052322)) else H(hhmm(m.kickoff), 38.sp, color = Color.White)
                    if (state.isNotEmpty()) Text(state, Modifier.padding(top = 6.dp), color = if (m.live) pal.main else pale, fontWeight = FontWeight.SemiBold)
                } else Column(Modifier.weight(1f).clickable { n.go("club/${k.id}") }, horizontalAlignment = Alignment.CenterHorizontally) { Shirt(k, 52.dp); H(k.name, 18.sp, Modifier.padding(top = 6.dp), color = Color.White, align = TextAlign.Center) }
            }
        }
        if (c.d.events.any { it.goal }) Row(Modifier.padding(top = 10.dp), Arrangement.spacedBy(8.dp)) {
            Text(scorers(c, "home"), Modifier.weight(1f), color = pale, fontSize = 13.sp, textAlign = TextAlign.End, lineHeight = 17.sp); Text("⚽", fontSize = 12.sp); Text(scorers(c, "away"), Modifier.weight(1f), color = pale, fontSize = 13.sp, lineHeight = 17.sp)
        }
    }
}

private fun scorers(c: Ctx, side: String): String {
    val g = LinkedHashMap<String, MutableList<String>>()
    c.d.events.filter { it.side == side && it.goal }.forEach { e ->
        val name = shortName(c.name(e.pid, e.name).ifEmpty { if (e.kind == "own") "Own goal" else "Goal" }) + if (e.kind == "own" && e.pid != null) " (og)" else ""
        g.getOrPut(name) { mutableListOf() } += e.at + if (e.kind == "pen") " (pen)" else ""
    }
    return g.entries.joinToString("\n") { "${it.key} ${it.value.joinToString()}" }
}

/* ---------- Details ---------- */

@Composable
private fun DetailsTab(c: Ctx, poll: Res<Poll>) {
    val d = c.d; val m = c.m
    d.p(c.top)?.let { p ->
        Head(c.topName, if (d.motm?.final == true) "Highest Maravvi rating" else "Changes as the match goes on")
        Row(Modifier.fillMaxWidth().clip(cardShape).background(pal.tint).border(1.dp, pal.main, cardShape).clickable { c.open(p.id) }.padding(14.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            Shirt(c.h.club(p.club), 40.dp)
            Column(Modifier.weight(1f)) {
                B("${p.name} ★", size = 17.sp)
                val bits = listOfNotNull(c.h.club(p.club).name, if (p.goals > 0) plural(p.goals, "goal") else null, if (p.assists > 0) plural(p.assists, "assist") else null, if (p.pos == "GK" && p.saves > 0) plural(p.saves, "save") else null, if (p.pos in setOf("GK", "DEF") && p.minutes >= 60 && p.conceded == 0) "clean sheet" else null)
                Soft(bits.joinToString(" · "))
            }
            p.rating?.let { Rate(it.total, 24) }
        }
    }
    Vote(c, poll)
    Momentum(c)
    if (m.started) {
        if (d.basic) { Spacer(Modifier.height(14.dp)); Note("Score only", "Scorers, cards and line-ups are not available for this match.") }
        else if (d.events.isEmpty()) { Spacer(Modifier.height(14.dp)); Note("No events yet", "Goals, cards and substitutions appear here as they are reported.") }
        else {
            val (one, two) = d.events.partition { (it.min ?: 0) <= 45 }; val half = d.half
            Half(c, "First half", half?.joinToString("–") ?: "", one, "No goals, cards or changes.")
            if (half != null || two.isNotEmpty()) Half(c, "Second half", if (m.finished && half?.size == 2) "${(m.hs ?: 0) - half[0]}–${(m.`as` ?: 0) - half[1]}" else "", two, if (m.finished) "No goals, cards or changes." else "Nothing to report yet.")
        }
    }
    Head("In the table"); LeagueTable(c.h, c.h.table.filter { it.club == m.home || it.club == m.away }, false)
}

@Composable
private fun Half(c: Ctx, title: String, right: String, list: List<Event>, none: String) {
    Head(title, right)
    if (list.isEmpty()) Box1(pad = 16.dp) { Soft(none) } else Rows(list) { EventRow(c, it) }
}

@Composable
private fun Mark(kind: String) = when (kind) {
    "goal", "pen", "own" -> Text("⚽", fontSize = 15.sp); "penmiss" -> Text("✕", color = pal.loss, fontWeight = FontWeight.Bold)
    "yellow" -> YellowCard(); "red" -> YellowCard(false); "sub" -> Icon(Icons.swap, null, Modifier.size(17.dp), tint = pal.soft)
    "var" -> Text("VAR", Modifier.clip(RoundedCornerShape(3.dp)).background(pal.ink).padding(horizontal = 4.dp), color = pal.card, fontSize = 10.sp, fontWeight = FontWeight.Bold)
    else -> {}
}

@Composable
private fun EventRow(c: Ctx, e: Event) {
    val home = e.side == "home"; val who = c.name(e.pid, e.name)
    val title = when (e.kind) { "goal" -> who.ifEmpty { "Goal" }; "pen" -> "$who (pen)"; "own" -> if (who.isEmpty()) "Own goal" else "$who (own goal)"; "sub" -> c.name(e.`in`, e.inName); "var" -> "VAR check"; else -> who }
    val sub = when (e.kind) { "goal" -> c.name(e.assist, e.assistName).let { if (it.isEmpty()) "Goal" else "Assist: $it" }; "penmiss" -> "Missed penalty"; "yellow" -> "Yellow card"; "red" -> "Red card"; "sub" -> c.name(e.out, e.outName).let { if (it.isEmpty()) "Substitution" else "for $it" }; "var" -> e.text ?: ""; else -> "" }
    val id = if (e.kind == "sub") e.`in` else e.pid
    val body: @Composable (Modifier) -> Unit = { mod ->
        Row(mod.then(if (id != null && c.d.p(id) != null) Modifier.clickable { c.open(id) } else Modifier), if (home) Arrangement.spacedBy(8.dp, Alignment.End) else Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            if (!home) Mark(e.kind)
            Column(Modifier.weight(1f, false), horizontalAlignment = if (home) Alignment.End else Alignment.Start) {
                Text(title + (e.score?.let { "  ${it.joinToString("–")}" } ?: ""), fontWeight = if (e.goal) FontWeight.Bold else FontWeight.Normal, textAlign = if (home) TextAlign.End else TextAlign.Start, fontSize = 14.sp, lineHeight = 17.sp)
                if (sub.isNotEmpty()) Soft(sub, size = 12.sp, align = if (home) TextAlign.End else TextAlign.Start)
            }
            if (home) Mark(e.kind)
        }
    }
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 10.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
        if (home) body(Modifier.weight(1f)) else Spacer(Modifier.weight(1f))
        H(e.at, 16.sp, Modifier.width(50.dp), color = pal.soft, align = TextAlign.Center)
        if (home) Spacer(Modifier.weight(1f)) else body(Modifier.weight(1f))
    }
}

@Composable
private fun Vote(c: Ctx, res: Res<Poll>) {
    val poll = res.data ?: return; val ctx = LocalContext.current; val scope = rememberCoroutineScope()
    if (poll.state == "none") return
    val votes = plural(poll.total, "vote"); val end = if (c.d.simulated) "1 minute after the match is simulated" else "30 minutes after full time"
    Head("Player of the match", if (poll.state == "soon") "" else votes)
    if (poll.state == "soon") { Box1(pad = 16.dp) { Soft("Voting opens at kick-off and closes $end.", size = 14.sp) }; return }
    val results = poll.results
    if (poll.state == "closed") {
        if (results.isNullOrEmpty()) Box1(pad = 16.dp) { Soft("Voting has closed. Nobody voted in this match.", size = 14.sp) }
        else Rows(results.take(5)) { r ->
            val part = r.votes.toFloat() / poll.total.coerceAtLeast(1)
            Item({ if (c.d.p(r.id) != null) c.open(r.id) }) { Column(Modifier.weight(1.3f)) { Text((if (r.votes == results[0].votes) "★ " else "") + c.name(r.id, r.name)); if (poll.mine == r.id) Soft("your vote", size = 12.sp) }; Bar(part, modifier = Modifier.weight(1f)); H("${Math.round(part * 100)}%", 17.sp, Modifier.width(44.dp), align = TextAlign.End) }
        }
        return
    }
    var pick by rememberSaveable(poll.mine) { mutableStateOf(poll.mine) }; var busy by remember { mutableStateOf(false) }
    val opts = listOf(c.m.home, c.m.away).flatMap { t -> c.d.players.filter { it.club == t && it.minutes > 0 }.sortedByDescending { it.rating?.total ?: 0.0 } }
    Box1(pad = 14.dp) {
        B(if (poll.mine != null) "Your vote is in. You can change it until voting closes." else "Who was the best player?", Modifier.padding(bottom = 10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Pick(opts.map { it.id as Int? to it.name }, pick, Modifier.weight(1f), "Choose a player", { id -> c.h.club(c.d.p(id)?.club ?: 0).name }) { pick = it }
            Btn(if (poll.mine != null) "Change" else "Vote", main = true, enabled = pick != null, busy = busy) {
                busy = true
                scope.launch {
                    try { Net.post("/poll/${c.m.id}", buildJsonObject { put("player", pick) }); toast(ctx, "Your vote is in.") } catch (e: ApiError) { toast(ctx, e.message!!) }
                    busy = false; res.reload()
                }
            }
        }
        Soft(if (poll.closes != null && fmt(poll.closes, "yyyy").toInt() > 2000) "Voting closes at ${hhmm(poll.closes)}, then the result appears here." else "Voting closes $end, then the result appears here.", Modifier.padding(top = 10.dp))
    }
}

@Composable
private fun Clubs2(c: Ctx) = Row(Modifier.fillMaxWidth().padding(bottom = 6.dp), Arrangement.SpaceBetween) { Key(pal.home, c.home.name, Modifier.weight(1f, false)); Spacer(Modifier.width(10.dp)); Key(pal.away, c.away.name, Modifier.weight(1f, false)) }

@Composable
private fun Momentum(c: Ctx) {
    val v = c.d.momentum
    if (v.isNullOrEmpty()) { if (c.m.started && !c.d.pl) { Head("Match momentum"); Box1(pad = 16.dp) { Soft("The results feed does not supply momentum for this match.", size = 14.sp) } }; return }
    Head("Match momentum")
    Box1(pad = 14.dp) {
        Clubs2(c)
        val hc = pal.home; val ac = pal.away; val line = pal.line; val ink = pal.ink; val goals = c.d.events.filter { it.goal }
        Canvas(Modifier.fillMaxWidth().height(110.dp).semantics { contentDescription = "Which side was on top, minute by minute. Home above the line, away below. Dots are goals." }) {
            val step = size.width / (v.size + 2f); val mid = size.height / 2
            fun x(i: Int) = i * step + if (i >= 45) 2 * step else 0f
            drawLine(line, Offset(0f, mid), Offset(size.width, mid))
            v.forEachIndexed { i, y -> val t = (Math.abs(y) * .0042 * size.height).toFloat().coerceAtLeast(1f); drawRect(if (y >= 0) hc else ac, Offset(x(i), if (y >= 0) mid - t else mid), Size(step * .75f, t)) }
            drawLine(line, Offset(46 * step, 0f), Offset(46 * step, size.height), pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 8f)))
            goals.forEach { e -> drawCircle(ink, 4.dp.toPx(), Offset(x(((e.min ?: 1) - 1).coerceIn(0, v.size - 1)) + step / 2, if (e.side == "home") 5.dp.toPx() else size.height - 5.dp.toPx())) }
        }
        Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) { Soft("Kick-off"); Soft("Half-time"); Soft("Full time") }
    }
}

/* ---------- Commentary ---------- */

@Composable
private fun Commentary(c: Ctx) {
    if (c.d.basic) { Note("No commentary", "Match events are not available for this match."); return }
    if (c.d.commentary.isEmpty()) { Note("Commentary starts at kick-off", fmt(c.m.kickoff, "EEEE d MMMM, HH:mm")); return }
    Rows(c.d.commentary) { e ->
        val big = e.goal || e.kind == "red" || e.kind == "whistle"
        Row(Modifier.fillMaxWidth().background(if (big) pal.tint else Color.Transparent).padding(horizontal = 12.dp, vertical = 10.dp), Arrangement.spacedBy(6.dp)) {
            H(e.at, 16.sp, Modifier.width(42.dp), color = pal.soft); Box(Modifier.width(26.dp)) { Mark(e.kind) }
            Text(e.text ?: "", Modifier.weight(1f), fontWeight = if (big) FontWeight.SemiBold else FontWeight.Normal)
        }
    }
}

/* ---------- Line-ups ---------- */

private val SHOW = listOf("rating" to "Ratings", "height" to "Height", "age" to "Age", "nationality" to "Nationality", "distance" to "Distance covered", "value" to "Market value", "fantasy" to "Fantasy")
private val MORE = listOf("minutes" to "Minutes", "goals" to "Goals", "assists" to "Assists", "shots" to "Shots", "passes" to "Passes", "tackles" to "Tackles", "saves" to "Saves", "fouls" to "Fouls")

private fun value(p: MatchPlayer, k: String, started: Boolean): Double? = when (k) {
    "rating" -> if (started) p.rating?.total else p.avg; "height" -> p.bio?.height?.toDouble(); "age" -> p.bio?.age?.toDouble(); "distance" -> p.stats?.distance; "value" -> p.bio?.value
    "fantasy" -> if (started) p.fantasy?.points?.toDouble() else p.fantasy?.price; "minutes" -> p.minutes.toDouble(); "goals" -> p.goals.toDouble(); "assists" -> p.assists.toDouble(); "saves" -> p.saves.toDouble()
    "shots" -> p.stats?.shots; "passes" -> p.stats?.passes; "tackles" -> p.stats?.tackles; "fouls" -> p.stats?.fouls; else -> null
}
fun money(v: Double) = "MK ${if (v >= 10) Math.round(v).toString() else f1(v)}m"
private fun shown(p: MatchPlayer, k: String, started: Boolean, flagOnly: Boolean = false): String {
    if (k == "nationality") return p.bio?.nationality?.let { "${FLAG[it] ?: ""} ${if (flagOnly) "" else it}".trim() } ?: "–"
    val v = value(p, k, started) ?: return "–"
    return when (k) { "rating" -> f1(v); "height" -> "${num(v)} cm"; "distance" -> "${f1(v)} km"; "value" -> money(v); "fantasy" -> if (started) "${num(v)} pts" else "K${f1(v)}m"; else -> num(v) }
}

@Composable
private fun LineupTab(c: Ctx) {
    val m = c.m; val l = c.d.lineups; val home = l.home; val away = l.away; val started = m.started
    var view by rememberSaveable { mutableStateOf("pitch") }; var show by rememberSaveable { mutableStateOf("rating") }
    if (home != null && away != null && home.rows.isNotEmpty() && away.rows.isNotEmpty()) {
        if (home.expected) Tip("Expected line-ups. Confirmed line-ups appear 1 hour before kick-off, at ${hhmm(instant(m.kickoff).minusSeconds(3600).toString())}.") else if (!started) Tip("Confirmed line-ups.", pal.win)
        Chips(listOf("pitch" to "Pitch", "list" to "Player list"), view) { view = it; if (it == "pitch" && (c.d.pl || SHOW.none { s -> s.first == show })) show = "rating" }
        if (!c.d.pl) Chips(SHOW, show) { show = it }
        val why = when (show) {
            "rating" -> if (started) "" else "Before kick-off: each player's average rating this season."
            "fantasy" -> if (started) "Fantasy points scored in this match." else "Fantasy price."
            "distance" -> if (c.d.players.any { it.stats?.distance != null }) "Kilometres run in this match." else if (started) "The results feed does not supply distance covered." else "Distance covered appears once the match starts."
            "value" -> if (c.d.simulated) "Market value going into this match." else ""; else -> ""
        } + if (!c.d.simulated && show in setOf("height", "age", "nationality", "value")) " The results feed does not supply this." else ""
        if (why.isNotBlank()) Soft(why.trim(), Modifier.padding(bottom = 10.dp))
        if (view == "list") {
            val extra = MORE.filter { (k, _) -> c.d.players.any { value(it, k, started) != null } }
            if (extra.isNotEmpty() && started) Chips(extra, show) { show = it }
            val named = (home.rows.flatten() + home.subs + away.rows.flatten() + away.subs).toSet(); val words = show == "nationality"
            val ps = c.d.players.filter { if (started) it.minutes > 0 else it.id in named }.sortedWith(if (words) compareBy({ it.bio?.nationality ?: "~" }, { it.name }) else compareByDescending<MatchPlayer> { value(it, show, started) ?: -1.0 }.thenBy { it.name })
            val max = ps.maxOfOrNull { value(it, show, started) ?: 0.0 }?.coerceAtLeast(1.0) ?: 1.0
            if (ps.isEmpty()) Note("Nothing to show yet", "Players appear here once the line-ups are out.")
            else Rows(ps) { p -> Item({ c.open(p.id) }) { Shirt(c.h.club(p.club)); Column(Modifier.weight(1f), Arrangement.spacedBy(5.dp)) { Text(p.name + if (p.id == c.top) " ★" else ""); if (!words) Bar(((value(p, show, started) ?: 0.0) / max).toFloat(), if (p.club == m.home) pal.home else pal.away) }; H(shown(p, show, started), 17.sp) } }
        } else Shareable("${c.home.name} v ${c.away.name}, line-ups", "$SITE/match/${m.id}?tab=lineups", if (c.d.simulated) "Simulated season, not real results" else "") { PitchView(c, home, away, show) }
    } else if (c.d.basic) Note("Line-ups not available", "The results service does not supply them for this match.")
    else Note("Line-ups not announced", "They appear here when the clubs name their teams, about 1 hour before kick-off.")

    if (home != null || away != null) {
        Head("Coaches and substitutes")
        listOf(m.home to home, m.away to away).forEach { (id, x) ->
            Soft(c.h.club(id).name, Modifier.padding(top = 4.dp, bottom = 6.dp), 15.sp, weight = FontWeight.Bold)
            Box1(Modifier.padding(bottom = 12.dp)) {
                Item { H("Coach", 15.sp, Modifier.width(48.dp), color = pal.soft); Text(x?.coach ?: "Not supplied", Modifier.weight(1f)) }
                x?.subs.orEmpty().mapNotNull { c.d.p(it) }.forEach { p ->
                    Line(); val on = c.d.events.find { it.kind == "sub" && it.`in` == p.id }
                    Item({ c.open(p.id) }) { H(p.pos, 15.sp, Modifier.width(48.dp), color = pal.soft); Text(p.name, Modifier.weight(1f)); if (on != null) Soft("on ${on.at}"); p.rating?.let { Rate(it.total) } }
                }
            }
        }
    }
    if (!m.finished && !c.d.pl) {
        val n = nav; Head("Injuries and suspensions")
        listOf(m.home, m.away).forEach { id ->
            val ps = c.d.absent.filter { it.club == id }.sortedBy { "isud".indexOf(it.status) }
            Soft(c.h.club(id).name, Modifier.padding(top = 4.dp, bottom = 6.dp), 15.sp, weight = FontWeight.Bold)
            if (ps.isEmpty()) Box1(Modifier.padding(bottom = 12.dp), 14.dp) { Soft("Everyone is available.", size = 14.sp) }
            else Rows(ps, Modifier.padding(bottom = 12.dp)) { p -> Item({ n.go("player/${p.id}") }) { H(p.pos, 15.sp, Modifier.width(40.dp), color = pal.soft); Column(Modifier.weight(1f)) { Text(p.name); Soft((STATUS[p.status] ?: "") + (if (p.status == "d" && p.chance != null) ", ${p.chance}% chance" else "") + (p.reason?.let { " · $it" } ?: "")) }; Box(Modifier.size(11.dp).clip(CircleShape).background(when (p.status) { "d" -> Color(0xFFEAB308); "u" -> pal.draw; else -> pal.loss })) } }
        }
    }
}

fun DrawScope.grass(stripes: Int = 12) { for (i in 0 until stripes) drawRect(if (i % 2 == 0) Color(0xFF1F7A45) else Color(0xFF237F49), Offset(0f, size.height * i / stripes), Size(size.width, size.height / stripes + 1)) }

@Composable
private fun PitchView(c: Ctx, home: Lineup, away: Lineup, show: String) {
    val bar: @Composable (Club, Lineup) -> Unit = { k, l -> Row(Modifier.fillMaxWidth().background(pal.board).padding(horizontal = 14.dp, vertical = 9.dp), Arrangement.SpaceBetween) { Text(k.name, color = Color.White, fontWeight = FontWeight.Bold); Text(l.formation ?: "", color = Color.White) } }
    Column(Modifier.clip(cardShape)) {
        bar(c.home, home)
        BoxWithConstraints(Modifier.fillMaxWidth().aspectRatio(100 / 172f).drawBehind {
            grass(); val w = Color(0x70FFFFFF); val s = Stroke(1.2.dp.toPx())
            fun r(x: Float, y: Float, x2: Float, y2: Float) = drawRect(w, Offset(size.width * x / 100, size.height * y / 150), Size(size.width * (x2 - x) / 100, size.height * (y2 - y) / 150), style = s)
            r(2f, 2f, 98f, 148f); r(25f, 2f, 75f, 22f); r(38f, 2f, 62f, 9f); r(25f, 128f, 75f, 148f); r(38f, 141f, 62f, 148f)
            drawLine(w, Offset(size.width * .02f, size.height / 2), Offset(size.width * .98f, size.height / 2), s.width); drawCircle(w, size.width * .13f, center, style = s)
        }) {
            val pw = maxWidth; val ph = maxHeight; val cell = pw * .235f
            listOf(home to true, away to false).forEach { (l, top) ->
                l.rows.forEachIndexed { i, row ->
                    val y = (i + .55f) / l.rows.size * .485f
                    row.forEachIndexed { k, id ->
                        val p = c.d.p(id) ?: return@forEachIndexed; val x = (k + .5f) / row.size
                        Box(Modifier.offset(pw * (if (top) x else 1 - x) - cell / 2, ph * (if (top) y else 1 - y) - 31.dp).width(cell)) { PitchPlayer(c, p, show) }
                    }
                }
            }
        }
        bar(c.away, away)
    }
}

@Composable
private fun PitchPlayer(c: Ctx, p: MatchPlayer, show: String) =
    Column(Modifier.fillMaxWidth().clickable { c.open(p.id) }, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth(), Alignment.TopCenter) {
            Shirt(c.h.club(p.club), 40.dp, plain = true)
            val v = value(p, show, c.m.started)
            Box(Modifier.offset(x = 21.dp)) {
                if (show == "rating") { if (v != null) Rate(v, 13) }
                else { val t = shown(p, show, c.m.started, true); if (t != "–") Text(t, if (show == "nationality") Modifier else Modifier.clip(RoundedCornerShape(5.dp)).background(Color.White).padding(horizontal = 4.dp, vertical = 1.dp), color = Color(0xFF12211F), fontSize = if (show == "nationality") 15.sp else 11.sp, lineHeight = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1) }
            }
            Row(Modifier.offset(x = (-24).dp, y = 20.dp), Arrangement.spacedBy(1.dp), Alignment.CenterVertically) {
                if (p.goals > 0) Text("⚽".repeat(p.goals.coerceAtMost(3)), fontSize = 10.sp, lineHeight = 12.sp)
                if (p.yellow > 0) YellowCard(); if (p.red > 0) YellowCard(false)
                val off = c.d.events.any { it.kind == "sub" && it.out == p.id }
                if (off) Box(Modifier.size(13.dp).clip(CircleShape).background(Color.White), Alignment.Center) { Text("↓", color = Color(0xFFB91C1C), fontSize = 10.sp, lineHeight = 11.sp, fontWeight = FontWeight.Bold) }
            }
            if (p.id == c.top) Text("★", Modifier.offset(x = (-22).dp, y = (-4).dp), color = pal.main, fontSize = 18.sp)
        }
        H((p.num?.let { "$it " } ?: "") + shortName(p.name), 14.sp, Modifier.clip(RoundedCornerShape(4.dp)).background(Color(0xCC06302E)).padding(horizontal = 4.dp, vertical = 1.dp), color = Color.White, weight = FontWeight.SemiBold, lines = 1)
    }

/* ---------- Statistics ---------- */

@Composable
private fun StatsTab(c: Ctx) {
    val s = c.d.stats
    if (s.isNotEmpty()) { Box1(pad = 14.dp) { Clubs2(c); s.forEach { Duo(it.text(0), it.num(1), it.num(2), it.text(3)) } }; return }
    val a = c.h.table.find { it.club == c.m.home }; val b = c.h.table.find { it.club == c.m.away }
    if (c.m.started) { Note("No statistics for this match", "They appear after full time if the results feed supplies them."); return }
    if (a == null || b == null || a.p + b.p == 0) { Note("Statistics start at kick-off", "Neither club has played yet this season."); return }
    fun per(v: Int, p: Int) = if (p == 0) 0.0 else Math.round(v * 10.0 / p) / 10.0
    Head("Season so far")
    Box1(pad = 14.dp) { Clubs2(c); Duo("Points", a.pts.toDouble(), b.pts.toDouble()); Duo("Wins", a.w.toDouble(), b.w.toDouble()); Duo("Goals per match", per(a.gf, a.p), per(b.gf, b.p)); Duo("Conceded per match", per(a.ga, a.p), per(b.ga, b.p)) }
}

/* ---------- Head to head ---------- */

@Composable
private fun H2h(c: Ctx) {
    var view by rememberSaveable { mutableStateOf("meetings") }; val n = nav
    val m = c.m; val h = c.h; val newest = compareByDescending<Match> { millis(it.kickoff) }
    val done = h.matches.filter { it.finished && it.hs != null && it.status !in setOf("ABD", "CANC", "PST") && it.id != m.id }
    val meet = h.matches.filter { it.has(m.home) && it.has(m.away) && it.id != m.id }
    val played = ((if (m.finished) listOf(m) else emptyList()) + meet.filter { it.finished && it.hs != null }).sortedWith(newest)
    Chips(listOf("meetings" to "H2H", "streaks" to "Streaks", "goals" to "Goals against each other", "other" to "Other matches"), view) { view = it }
    when (view) {
        "meetings" -> {
            val w = played.count { it.score(m.home).let { (f, g) -> f > g } }; val l = played.count { it.score(m.home).let { (f, g) -> f < g } }
            Nums(listOf("$w" to "${c.home.name} wins", "${played.size - w - l}" to "Draws", "$l" to "${c.away.name} wins"), 3); Spacer(Modifier.height(14.dp))
            if (played.isEmpty()) Note("They have not met yet this season", "Results appear here after their first match.") else MatchList(h, played, true)
            val next = meet.filter { !it.finished }; if (next.isNotEmpty()) { Head("Next meeting"); MatchList(h, next, true) }
        }
        "streaks" -> {
            val tests = listOf<Pair<String, (Int, Int) -> Boolean>>("wins in a row" to { f, g -> f > g }, "matches unbeaten" to { f, g -> f >= g }, "matches without a win" to { f, g -> f <= g }, "defeats in a row" to { f, g -> f < g }, "matches scoring in a row" to { f, _ -> f > 0 }, "clean sheets in a row" to { _, g -> g == 0 })
            val rows = listOf(m.home, m.away).flatMap { id ->
                val games = (done + if (m.finished) listOf(m) else emptyList()).filter { it.has(id) }.sortedWith(newest)
                val r = tests.map { (name, t) -> Triple(id, games.takeWhile { g -> g.score(id).let { (f, a) -> t(f, a) } }.size, name) }.filter { it.second >= 2 }
                r.filterNot { x -> (x.third == "matches unbeaten" && r.any { it.third == "wins in a row" && it.second == x.second }) || (x.third == "matches without a win" && r.any { it.third == "defeats in a row" && it.second == x.second }) }
            }
            if (rows.isEmpty()) Note("No streaks yet", "A streak shows here from two matches in a row.") else Rows(rows) { (id, k, name) -> Item { Shirt(h.club(id)); Column(Modifier.weight(1f)) { Text(h.club(id).name); Soft(name) }; H("$k", 20.sp) } }
            if (played.isNotEmpty()) { Head("When they meet"); Rows(listOf("Both clubs scored" to played.count { (it.hs ?: 0) > 0 && (it.`as` ?: 0) > 0 }, "Over 2.5 goals" to played.count { (it.hs ?: 0) + (it.`as` ?: 0) > 2 })) { (name, k) -> Item { Text(name, Modifier.weight(1f)); H("$k of ${played.size}", 18.sp) } } }
        }
        "goals" -> if (c.d.scorers.isEmpty()) Note("No goals between them yet", "Scorers from this season's meetings are listed here.") else listOf(m.home, m.away).forEach { id ->
            Head(h.club(id).name, plural(played.sumOf { it.score(id).first }, "goal")); val s = c.d.scorers.filter { it.club == id }
            if (s.isEmpty()) Box1(pad = 14.dp) { Soft("No scorers.") } else Rows(s) { x -> Item(if (c.d.pl) null else ({ n.go("player/${x.id}") })) { Text(x.name, Modifier.weight(1f)); H("${x.goals}", 19.sp) } }
        }
        else -> listOf(m.home, m.away).forEach { id ->
            val list = done.filter { it.has(id) }.sortedWith(newest).take(5) + h.matches.filter { it.has(id) && !it.finished && it.id != m.id }.take(3)
            Head(h.club(id).name); if (list.isEmpty()) Box1(pad = 14.dp) { Soft("No other matches.") } else MatchList(h, list, true)
        }
    }
    Soft("This season only.", Modifier.padding(top = 10.dp))
}

/* ---------- Player panel ---------- */

private fun figures(p: MatchPlayer): List<Triple<String, Double, String>> = buildList {
    add(Triple("Goals", p.goals.toDouble(), "")); add(Triple("Assists", p.assists.toDouble(), "")); if (p.pos == "GK") add(Triple("Saves", p.saves.toDouble(), ""))
    p.stats?.run {
        listOf(Triple("Distance covered", distance, " km"), Triple("Shots", shots, ""), Triple("Shots on target", onTarget, ""), Triple("Passes", passes, ""), Triple("Pass accuracy", passAcc, "%"), Triple("Chances created", keyPasses, ""), Triple("Touches", touches, ""), Triple("Dribbles", dribbles, ""),
            Triple("Tackles", tackles, ""), Triple("Interceptions", interceptions, ""), Triple("Duels won", duelsWon, ""), Triple("Fouls", fouls, ""), Triple("Offsides", offsides, "")).forEach { (n, v, u) -> if (v != null) add(Triple(n, v, u)) }
    }
}

@Composable
private fun PlayerPanel(c: Ctx, id: Int, onOpen: (Int) -> Unit, onClose: () -> Unit) {
    val p = c.d.p(id) ?: return; val n = nav; val club = c.h.club(p.club)
    Sheet(onClose) { close ->
        Row(Modifier.fillMaxWidth().background(pal.board).padding(start = 16.dp, end = 4.dp, top = 10.dp, bottom = 10.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            Shirt(club, 38.dp)
            Column(Modifier.weight(1f)) { H(p.name, 21.sp, color = Color.White); if (p.id == c.top) Text("★ ${c.topName}", color = pal.main, fontSize = 12.sp, fontWeight = FontWeight.Bold); Text("${p.num?.let { "$it · " } ?: ""}${POS[p.pos] ?: ""} · ${club.name}", color = Color(0xFFC4D6D3), fontSize = 13.sp) }
            p.rating?.let { Rate(it.total, 20) }; IconButton(close) { Icon(Icons.close, "Close", tint = Color.White) }
        }
        PanelBody(c, p, Modifier.weight(1f, false)) { close(); n.go("player/${p.id}") }
        Line()
        val strip = c.d.players.filter { p.minutes == 0 || it.minutes > 0 }.sortedWith(compareBy<MatchPlayer> { it.club != p.club }.thenByDescending { it.rating?.total ?: 0.0 })
        LazyRow(Modifier.background(pal.card), contentPadding = PaddingValues(8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            items(strip, key = { it.id }) { x ->
                Column(Modifier.width(74.dp).clip(RoundedCornerShape(9.dp)).background(if (x.id == id) pal.tint else Color.Transparent).border(1.dp, if (x.id == id) pal.main else Color.Transparent, RoundedCornerShape(9.dp)).clickable { onOpen(x.id) }.padding(4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    x.rating?.let { Rate(it.total) } ?: H(x.pos, 15.sp)
                    Text(shortName(x.name), Modifier.padding(top = 3.dp), fontSize = 12.sp, lineHeight = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis); Box(Modifier.fillMaxWidth().height(3.dp).background(hex(c.h.club(x.club).color)))
                }
            }
        }
    }
}

@Composable
private fun PanelBody(c: Ctx, p: MatchPlayer, modifier: Modifier, onProfile: () -> Unit) {
    var compare by remember { mutableStateOf(false) }; var other by remember { mutableStateOf<Int?>(null) }
    Column(modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { if (!c.d.pl) Btn("View profile", Modifier.weight(1f), onClick = onProfile); Btn("Compare", Modifier.weight(1f), main = compare) { compare = !compare } }
        Spacer(Modifier.height(14.dp))
        if (compare) {
            val mates = listOf(c.m.home, c.m.away).flatMap { t -> c.d.players.filter { it.club == t && it.id != p.id && (p.minutes == 0 || it.minutes > 0) } }
            Pick(mates.map { it.id as Int? to it.name }, other, Modifier.fillMaxWidth(), "Compare with", { c.h.club(c.d.p(it)?.club ?: 0).name }) { other = it }
            c.d.p(other)?.let { v ->
                Spacer(Modifier.height(12.dp))
                Box1(pad = 14.dp) {
                    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) { Key(pal.home, p.name, Modifier.weight(1f, false)); Spacer(Modifier.width(8.dp)); Key(pal.away, v.name, Modifier.weight(1f, false)) }
                    if (p.rating != null && v.rating != null) Duo("Rating", p.rating.total, v.rating.total); Duo("Minutes", p.minutes.toDouble(), v.minutes.toDouble())
                    val b = figures(v).associateBy { it.first }; figures(p).forEach { (n, x, u) -> b[n]?.let { Duo(n, x, it.second, u) } }
                }
            }
            return@Column
        }
        if (p.minutes == 0) { Note("Did not play", "Match figures appear here once this player has played."); return@Column }
        val subOn = c.d.events.find { it.kind == "sub" && it.`in` == p.id }; val subOff = c.d.events.find { it.kind == "sub" && it.out == p.id }
        val on = p.on ?: subOn?.min ?: 0; val off = p.off ?: subOff?.min ?: (on + p.minutes); val end = maxOf(90, off).toFloat(); val hc = pal.home; val line = pal.line
        H("Minutes played", 18.sp, Modifier.padding(bottom = 8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Canvas(Modifier.weight(1f).height(10.dp).clip(CircleShape)) { drawRect(line); drawRect(hc, Offset(size.width * on / end, 0f), Size(size.width * (off - on) / end, size.height)) }
            H("${p.minutes}'", 20.sp, Modifier.padding(start = 12.dp))
        }
        Soft((if (subOn != null) "Came on ${subOn.at}" else "Started") + (if (subOff != null) ", went off ${subOff.at}" else if (p.red > 0) ", sent off" else if (c.m.finished) ", played to the end" else "") + ".", Modifier.padding(top = 6.dp))
        if (!c.d.pl) H("Heatmap", 18.sp, Modifier.padding(top = 18.dp, bottom = 8.dp))
        if (c.d.pl) Unit else if (p.heat.isNullOrEmpty()) Soft("The results feed does not supply player positions, so there is no heatmap for this match.") else { Heat(p.heat, p.name); Soft("Attacking left to right.", Modifier.padding(top = 6.dp)) }
        if (p.rating != null) {
            H("Rating breakdown", 18.sp, Modifier.padding(top = 18.dp, bottom = 8.dp))
            Box1 {
                p.rating.parts.forEachIndexed { i, x -> if (i > 0) Line(); val v = x.num(1); Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp)) { Text(x.text(0), Modifier.weight(1f)); H((if (i > 0 && v > 0) "+" else "") + f1(v), 17.sp, color = if (i > 0 && v > 0) pal.up else if (v < 0) pal.down else pal.ink) } }
                Row(Modifier.fillMaxWidth().background(pal.tint).padding(horizontal = 14.dp, vertical = 9.dp)) { B("Maravvi rating" + if (p.rating.total == 10.0 || p.rating.total == 3.0) " (limits are 3 and 10)" else "", Modifier.weight(1f)); H(f1(p.rating.total), 18.sp) }
            }
        }
        H("Match statistics", 18.sp, Modifier.padding(top = 18.dp, bottom = 8.dp)); Nums(figures(p).map { (n, v, u) -> num(v) + u to n }, 3, 21.sp)
    }
}

fun DrawScope.sidePitch() {
    drawRect(Color(0xFF14502F)); val w = Color(0x66FFFFFF); val s = Stroke(1.dp.toPx()); val k = size.width / 150f
    fun r(x: Float, y: Float, a: Float, b: Float) = drawRect(w, Offset(x * k, y * k), Size(a * k, b * k), style = s)
    r(3f, 3f, 144f, 94f); r(3f, 27f, 19f, 46f); r(128f, 27f, 19f, 46f); drawLine(w, Offset(75 * k, 3 * k), Offset(75 * k, 97 * k), s.width); drawCircle(w, 12 * k, Offset(75 * k, 50 * k), style = s)
}

@Composable
fun Heat(points: List<List<Double>>, name: String) = Canvas(Modifier.fillMaxWidth().aspectRatio(1.5f).clip(RoundedCornerShape(8.dp)).semantics { contentDescription = "Where $name played, attacking to the right" }) {
    sidePitch(); val k = size.width / 150f
    points.filter { it.size >= 3 }.forEach { (x, y, w) ->
        val at = Offset(((3 + y * 1.44) * k).toFloat(), ((3 + x * .94) * k).toFloat()); val r = ((9 + w * 7) * k).toFloat()
        drawCircle(Brush.radialGradient(0f to Color(0x9EFFB020), .5f to Color(0x42FF5A1F), 1f to Color(0x00FF5A1F), center = at, radius = r), r, at)
    }
}
