package com.maravvi.score

import android.Manifest
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.maravvi.core.*
import java.time.LocalDate

const val SITE = "https://score.maravvi.com"

/* ---------- Small pieces ---------- */

@Composable
fun Shirt(c: Club, size: Dp = 26.dp, plain: Boolean = false) {
    val kit: @Composable () -> Unit = { Kit(hex(c.color), hex(c.color2, Color.White), size) }
    if (plain || c.logo == null) kit() else WebImage(c.logo, Modifier.size(size), fallback = kit)
}

@Composable
fun Tiles(m: Match, size: Int = 24, board: Color = pal.board) =
    Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        listOf(m.hs ?: 0, m.`as` ?: 0).forEach {
            Box(Modifier.clip(RoundedCornerShape((size / 5).dp)).background(if (m.live) pal.main else board).widthIn(min = (size * 1.32f).dp).padding(horizontal = (size / 4).dp, vertical = (size / 7).dp), Alignment.Center) {
                H("$it", size.sp, color = if (m.live) pal.onMain else Color.White)
            }
        }
    }

/** The minute keeps counting between two answers of the server. */
@Composable
fun stateOf(m: Match): String {
    if (!m.live) return m.state()
    val s by produceState(m.state(), m) { while (true) { value = m.state(); kotlinx.coroutines.delay(15000) } }
    return s
}

@Composable
fun MatchRow(h: Home, m: Match, date: Boolean = false) {
    val n = nav; val a = h.club(m.home); val b = h.club(m.away); val state = stateOf(m)
    Row(Modifier.fillMaxWidth().clickable { n.go("match/${m.id}") }.heightIn(min = 62.dp).padding(horizontal = 10.dp, vertical = 9.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        H(a.name, 17.sp, Modifier.weight(1f), weight = FontWeight.SemiBold, align = TextAlign.End); Shirt(a)
        Column(Modifier.widthIn(min = 78.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (m.scored) Tiles(m) else H(hhmm(m.kickoff), 21.sp)
            val line = if (date) fmt(m.kickoff, "d MMM") + if (state.isNotEmpty() && !m.finished) " · $state" else "" else state
            if (line.isNotEmpty()) Text((if (m.live) "● " else "") + line, Modifier.padding(top = 3.dp), color = if (m.live) pal.live else pal.soft, fontSize = 12.sp, lineHeight = 14.sp, fontWeight = FontWeight.SemiBold)
        }
        Shirt(b); H(b.name, 17.sp, Modifier.weight(1f), weight = FontWeight.SemiBold)
    }
}

@Composable
fun MatchList(h: Home, ms: List<Match>, date: Boolean = false) = Rows(ms) { MatchRow(h, it, date) }

@Composable
fun SimNote(on: Boolean) { if (on) Row(Modifier.fillMaxWidth().padding(bottom = 14.dp).clip(RoundedCornerShape(10.dp)).background(pal.tint).border(1.dp, pal.main, RoundedCornerShape(10.dp)).padding(horizontal = 13.dp, vertical = 9.dp)) { Text("Simulated season. These are not real results.", fontSize = 13.sp) } }

@Composable
fun Star(id: Int, name: String) {
    val on = id in Mine.clubs; val ctx = LocalContext.current
    IconButton({ Mine.flip(id); Alerts.sync(ctx) }) { Icon(if (on) Icons.starOn else Icons.star, if (on) "Stop following $name" else "Follow $name", tint = if (on) pal.main else pal.soft) }
}

/** Switch between the two leagues. Not there while the server has only one. */
@Composable
fun LeagueBar(h: Home) {
    val pl = LocalPl.current.data ?: return
    if (pl.matches.isEmpty()) return
    val live = pl.matches.count { it.live }
    Chips(listOf("mw" to "Malawi", "pl" to "Premier League" + if (live > 0) " · $live live" else ""), h.league) { Mine.pick(it) }
}

@Composable
fun LateNote(h: Home?) { if (h?.late == true) Soft("Premier League scores come from football-data.org and can arrive late.", Modifier.padding(bottom = 12.dp)) }

/* ---------- Matches ---------- */

@Composable
fun MatchesPage() {
    val res = LocalHome.current
    var picked by rememberSaveable(Mine.league) { mutableStateOf<String?>(null) }
    DataPage(res) { h ->
        item { LeagueBar(h); LateNote(h); SimNote(h.simulated) }
        if (h.matches.isEmpty()) { item { Note("No matches yet", "The schedule appears here as soon as it is ready.") }; return@DataPage }
        val days = h.matches.groupBy { it.day }.toSortedMap(); val keys = days.keys.toList(); val now = today()
        val pick = picked?.let { LocalDate.parse(it) }?.takeIf { it in days } ?: now.takeIf { it in days } ?: keys.firstOrNull { it > now } ?: keys.last()
        item(key = "days-${h.league}") { Days(keys, pick, now) { picked = it.toString() } }
        val list = days[pick]!!.sortedByDescending { it.live }
        val live = h.matches.filter { it.live && it.day != pick }
        val (fav, rest) = list.partition { it.home in Mine.clubs || it.away in Mine.clubs }
        if (live.isNotEmpty()) item { Head("Live now"); MatchList(h, live) }
        item {
            val name = fmt(pick, "EEEE d MMMM")
            Head(when (pick) { now -> "Today, $name"; now.plusDays(1) -> "Tomorrow, $name"; now.minusDays(1) -> "Yesterday, $name"; else -> name })
            Soft("Gameweek " + list.map { it.gw }.distinct().joinToString(), Modifier.padding(bottom = 8.dp))
        }
        if (fav.isNotEmpty() && rest.isNotEmpty()) {
            item { Soft("Your clubs", Modifier.padding(bottom = 6.dp), 15.sp, weight = FontWeight.Bold); MatchList(h, fav); Soft("Other matches", Modifier.padding(top = 16.dp, bottom = 6.dp), 15.sp, weight = FontWeight.Bold); MatchList(h, rest) }
        } else item { MatchList(h, list) }
    }
}

@Composable
private fun Days(keys: List<LocalDate>, pick: LocalDate, now: LocalDate, onPick: (LocalDate) -> Unit) {
    val at = keys.indexOf(pick).coerceAtLeast(0)
    val state = rememberLazyListState((at - 2).coerceAtLeast(0))
    LazyRow(state = state, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        itemsIndexed(keys) { _, k ->
            val on = k == pick
            Column(Modifier.widthIn(min = 62.dp).clip(RoundedCornerShape(10.dp)).background(if (on) pal.chipOn else pal.card).border(1.dp, if (on) pal.chipOn else pal.line, RoundedCornerShape(10.dp)).clickable { onPick(k) }.padding(horizontal = 9.dp, vertical = 7.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(if (k == now) "Today" else fmt(k, "EEE"), color = if (on) Color(0xFFCFE1DE) else pal.soft, fontSize = 12.sp, lineHeight = 15.sp)
                H(fmt(k, "d MMM"), 17.sp, color = if (on) pal.onChip else pal.ink)
            }
        }
    }
}

/* ---------- Table ---------- */

@Composable
fun LeagueTable(h: Home, rows: List<TableRow>, full: Boolean = true, mark: Set<Int> = emptySet()) {
    val n = nav; val zoned = rows.any { r -> h.table.any { it === r } }
    val picked = pal.home.copy(alpha = .15f); val live = pal.tint; val mine = pal.main.copy(alpha = .10f)
    val cols = if (full) listOf(Col("#", 24.dp), Col("Club", 0.dp, true), Col("P", 23.dp), Col("W", 23.dp), Col("D", 23.dp), Col("L", 23.dp), Col("GD", 33.dp), Col("Pts", 34.dp), Col("Goals", 52.dp), Col("Form", 122.dp))
        else listOf(Col("#", 26.dp), Col("Club", 0.dp, true), Col("P", 28.dp), Col("GD", 36.dp), Col("Pts", 36.dp))
    val caf = pal.win; val rel = pal.loss
    Box1 {
        Grid(cols, rows.size, 1, 126.dp, onRow = { n.go("club/${rows[it].club}") },
            rowColor = { val r = rows[it]; if (r.club in mark) picked else if (r.live) live else if (mark.isEmpty() && r.club in Mine.clubs) mine else Color.Transparent },
            edge = { val r = rows[it]; if (!zoned) Color.Transparent else if (r.pos <= h.top) caf else if (r.pos > h.table.size - 3) rel else Color.Transparent }) { i, c ->
            val r = rows[i]
            when (cols[c].name) {
                "#" -> Text("${r.pos}")
                "Club" -> Row(verticalAlignment = Alignment.CenterVertically) {
                    Shirt(h.club(r.club), 22.dp); Spacer(Modifier.width(7.dp))
                    Column { B(h.club(r.club).name, size = 14.sp, lines = 2); if (zoned && r.pos == 1 && r.p > 0) Text(if (h.over) "🏆 Champions" else "🏆 Leaders", color = pal.live, fontSize = 11.sp, lineHeight = 13.sp, fontWeight = FontWeight.Bold) }
                }
                "P" -> Text("${r.p}"); "W" -> Text("${r.w}"); "D" -> Text("${r.d}"); "L" -> Text("${r.l}")
                "GD" -> Text((if (r.gd > 0) "+" else "") + r.gd); "Pts" -> H("${r.pts}", 19.sp); "Goals" -> Text("${r.gf}:${r.ga}")
                else -> Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) { r.form.forEach { FormMark(it.r) } }
            }
        }
    }
    if (zoned && full) Row(Modifier.padding(top = 8.dp), Arrangement.spacedBy(14.dp)) { Key(caf, if (h.pl) "Top 4: Champions League" else "Top 3: CAF places"); Key(rel, "Bottom 3: relegation") }
}

@Composable
fun TablePage() {
    val res = LocalHome.current; var by by rememberSaveable { mutableStateOf("all") }
    DataPage(res) { h ->
        item { H("Table", 28.sp, Modifier.padding(bottom = 12.dp)); LeagueBar(h); LateNote(h); SimNote(h.simulated) }
        if (h.table.isEmpty()) { item { Note("No matches yet", "The table appears once the schedule is ready.") }; return@DataPage }
        item {
            Chips(listOf("all" to "All", "home" to "Home", "away" to "Away"), by) { by = it }
            Shareable("${h.title} table", "$SITE/table" + if (h.pl) "?league=pl" else "", if (h.simulated) "Simulated season, not real results" else "") { LeagueTable(h, when (by) { "home" -> h.tableHome; "away" -> h.tableAway; else -> h.table }) }
            if (h.table.any { it.live }) Soft("Highlighted clubs are playing now. Their points count the score as it stands.")
        }
    }
}

/* ---------- Player stats ---------- */

private class Board(val name: String, val what: String, val of: (PlayerStat) -> Int)
private val BOARDS = linkedMapOf("goals" to Board("Goals", "goals") { it.goals }, "assists" to Board("Assists", "assists") { it.assists }, "clean_sheets" to Board("Clean sheets", "clean sheets") { it.clean_sheets }, "saves" to Board("Saves", "saves") { it.saves }, "yellow" to Board("Yellow cards", "yellow cards") { it.yellow }, "red" to Board("Red cards", "red cards") { it.red })

@Composable
fun PlayerRow(h: Home?, rank: String, club: Int, name: String, sub: String, value: String, onClick: (() -> Unit)?) = Item(onClick) {
    if (rank.isNotEmpty()) H(rank, 16.sp, Modifier.width(30.dp), color = pal.soft, weight = FontWeight.SemiBold)
    if (h != null) Shirt(h.club(club))
    Column(Modifier.weight(1f)) { B(name); if (sub.isNotEmpty()) Soft(sub) }
    H(value, 20.sp)
}

@Composable
fun StatsPage() {
    val n = nav; val h = LocalHome.current.data
    val pl = h?.pl == true
    val res = rememberRes<List<PlayerStat>>(if (pl) "/pl/stats" else "/stats", LocalTick.current)
    val all = rememberRes<List<Named>>("/players")
    var by0 by rememberSaveable { mutableStateOf("goals") }; var q by rememberSaveable { mutableStateOf("") }
    DataPage(res) { list ->
        // The Premier League service may not send every figure: offer only the lists that have something in them
        val boards = BOARDS.filter { (k, x) -> !pl || k == "goals" || list.any { x.of(it) > 0 } }
        val by = by0.takeIf { it in boards } ?: "goals"; val b = BOARDS[by]!!
        item { H("Player stats", 28.sp, Modifier.padding(bottom = 12.dp)); if (h != null) LeagueBar(h); if (!pl) SearchField(q, "Find a player") { q = it }; Spacer(Modifier.height(12.dp)) }
        if (q.isNotBlank() && !pl) {
            val hit = all.data.orEmpty().filter { it.name.contains(q.trim(), true) }.take(30)
            item { if (hit.isEmpty()) Note("No player found", "Check the spelling, or try the last name only.") else Rows(hit) { p -> PlayerRow(h, p.pos, p.club, p.name, h?.club(p.club)?.name ?: "", "") { n.go("player/${p.id}") } } }
            return@DataPage
        }
        item { Chips(boards.map { it.key to it.value.name }, by) { by0 = it } }
        val top = list.filter { b.of(it) > 0 && (by != "clean_sheets" || it.pos == "GK" || it.pos == "DEF") }.sortedWith(compareByDescending<PlayerStat> { b.of(it) }.thenBy { it.minutes }.thenBy { it.name }).take(25)
        item {
            if (top.isEmpty()) Note("No ${b.what} recorded", "This list fills in as match details arrive.")
            else Shareable("Player stats, ${b.name.lowercase()}", "$SITE/stats?by=$by" + if (pl) "&league=pl" else "") { Rows(top.map { p -> p to (1 + top.count { b.of(it) > b.of(p) }) }) { (p, r) -> PlayerRow(h, "$r", p.club, p.name, "${h?.club(p.club)?.name ?: ""} · ${plural(p.apps, "match", "matches")}", "${b.of(p)}", if (pl) null else ({ n.go("player/${p.id}") })) } }
        }
    }
}

/* ---------- Clubs ---------- */

@Composable
fun ClubsPage() {
    val n = nav
    DataPage(LocalHome.current) { h ->
        item { H("Clubs", 28.sp); Soft("Star your clubs to see their matches first.", Modifier.padding(top = 4.dp, bottom = 14.dp), 15.sp); LeagueBar(h) }
        item { if (h.clubs.isEmpty()) Note("No clubs yet", "They appear here as soon as the season is ready.") else Rows(h.clubs) { c -> Item({ n.go("club/${c.id}") }) { Shirt(c, 30.dp); B(c.name, Modifier.weight(1f)); Star(c.id, c.name) } } }
    }
}

@Composable
fun ClubPage(id: Int) {
    val n = nav; val home = LocalHome.current
    val squad = rememberRes<List<SquadPlayer>>("/squad/$id", LocalTick.current)
    DataPage(home, onPull = { squad.reload() }) { h ->
        val c = h.clubs.find { it.id == id } ?: run { item { Note("Club not found", "This club is not in the league this season.") }; return@DataPage }
        val ms = h.matches.filter { it.has(id) }; val t = h.table.find { it.club == id }
        val now = ms.filter { it.live }; val next = ms.filter { !it.finished && !it.live && it.status != "CANC" && it.status != "ABD" }.take(5); val done = ms.filter { it.finished }.reversed().take(10)
        item { Row(Modifier.padding(bottom = 14.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Shirt(c, 50.dp); H(c.name, 27.sp, Modifier.weight(1f)); Star(c.id, c.name) } }
        if (t != null) item { Nums(listOf(ordinal(t.pos) to "Position", "${t.pts}" to "Points", "${t.w}-${t.d}-${t.l}" to "W-D-L", "${t.gf}:${t.ga}" to "Goals")) }
        if (now.isNotEmpty()) item { Head("Playing now"); MatchList(h, now) }
        if (next.isNotEmpty()) item { Head("Next matches"); MatchList(h, next, true) }
        if (done.isNotEmpty()) item { Head("Results"); MatchList(h, done, true) }
        item {
            Head("Squad"); val s = squad.data
            if (s == null) Soft(squad.error?.message ?: "Loading…") else if (s.isEmpty()) Note("Squad not available", "Players appear once the feed sends this club's squad.")
            else Rows(s) { p -> Item(if (h.pl) null else ({ n.go("player/${p.id}") })) { H(p.pos, 15.sp, Modifier.width(36.dp), color = pal.soft); Text(p.name, Modifier.weight(1f)); Soft("${plural(p.apps, "match", "matches")}, ${plural(p.goals, "goal")}") } }
        }
    }
}

/* ---------- Fantasy ---------- */

fun openFantasy(ctx: android.content.Context) {
    val app = ctx.packageManager.getLaunchIntentForPackage("com.maravvi.fantasy")
    if (app != null) ctx.startActivity(app) else toast(ctx, "Install the Maravvi Fantasy app to play.")
}

@Composable
fun FantasyPage() {
    val ctx = LocalContext.current; val res = rememberRes<FantasyHome>("/fantasy")
    DataPage(res) { f ->
        item {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(pal.brand).padding(18.dp)) {
                H("Manage your own team", 26.sp, color = Color.White)
                Text("Pick 15 players from the league, choose a captain and score points from the same matches you follow here. Start a private league with friends.", Modifier.padding(top = 6.dp, bottom = 14.dp), color = Color(0xFFD5E5E3))
                Btn("Open Maravvi Fantasy", main = true) { openFantasy(ctx) }
                f.next?.let { Text("Gameweek ${it.number} deadline: ${fmt(it.deadline, "EEEE d MMMM, HH:mm")}", Modifier.padding(top = 12.dp), color = Color.White, fontSize = 14.sp) }
            }
        }
        item {
            Head("Leaderboard", plural(f.teams, "team"))
            if (f.top.isEmpty()) Note("Nobody has picked a team yet", "Be the first on the leaderboard.")
            else Rows(f.top.mapIndexed { i, t -> i + 1 to t }) { (i, t) -> Item { H("$i", 16.sp, Modifier.width(30.dp), color = pal.soft); Column(Modifier.weight(1f)) { B(t.team); Soft(t.manager) }; H("${t.points}", 20.sp) } }
        }
    }
}

/* ---------- Alerts ---------- */

@Composable
fun AlertsPage() {
    val ctx = LocalContext.current; val home = LocalHome.current
    var on by remember { mutableStateOf(Alerts.on) }; var ok by remember { mutableStateOf(Alerts.allowed(ctx)) }
    var kinds by remember { mutableStateOf(Alerts.kinds) }; var all by remember { mutableStateOf(Alerts.all) }; var allPl by remember { mutableStateOf(Alerts.allPl) }; val pl = LocalPl.current.data?.takeIf { it.matches.isNotEmpty() }; var clubs by remember { mutableStateOf(Mine.clubs) }
    val save = { Mine.set(clubs); Alerts.turnOn(ctx, all, allPl, kinds); on = true; toast(ctx, "Alerts saved.") }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { yes -> ok = yes; if (yes) save() else toast(ctx, "Notifications were not allowed.") }
    DataPage(home) { h ->
        item { Text("Get a notification when something happens, even with the app closed.", color = pal.soft) }
        if (on && !ok) item { Spacer(Modifier.height(12.dp)); Note("Notifications are blocked", "Allow them for Maravvi Score in your phone's settings.", "Open settings") { ctx.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)) } }
        if (!Alerts.hasPlay(ctx)) item { Spacer(Modifier.height(12.dp)); Tip("This phone has no Google Play services, so the app checks the scores about every 15 minutes instead of at once.") }
        item { Head("Tell me about"); Rows(Alerts.KINDS) { (k, n) -> Check(n, k in kinds) { kinds = if (it) kinds + k else kinds - k } } }
        item {
            Head("For these clubs")
            val group: @Composable (Home, String, Boolean, (Boolean) -> Unit) -> Unit = { x, every, now, set ->
                if (pl != null) Soft(x.title, Modifier.padding(top = 4.dp, bottom = 6.dp), 15.sp, weight = FontWeight.Bold)
                Box1(Modifier.padding(bottom = 12.dp)) {
                    Check(every, now, bold = true, onChange = set)
                    x.clubs.forEach { c -> Line(); Check(c.name, c.id in clubs, c) { clubs = if (it) clubs + c.id else clubs - c.id } }
                }
            }
            group(h, if (pl != null) "Every Malawi match" else "Every match", all) { all = it }
            if (pl != null) { LateNote(pl); group(pl, "Every Premier League match", allPl) { allPl = it } }
        }
        item {
            Row(Modifier.padding(top = 16.dp), Arrangement.spacedBy(8.dp)) {
                Btn(if (on) "Save changes" else "Turn on alerts", Modifier.weight(1f), main = true) {
                    if (kinds.isEmpty()) toast(ctx, "Choose at least one kind of alert.") else if (!all && !allPl && clubs.isEmpty()) toast(ctx, "Choose a club, or every match.")
                    else if (!Alerts.allowed(ctx) && Build.VERSION.SDK_INT >= 33) ask.launch(Manifest.permission.POST_NOTIFICATIONS) else save()
                }
                if (on) Btn("Turn off alerts", Modifier.weight(1f)) { Alerts.turnOff(ctx); on = false; toast(ctx, "Alerts are off.") }
            }
            LinkText("Privacy notice", Modifier.padding(top = 8.dp)) { openLink(ctx, "$SITE/privacy") }
        }
    }
}

@Composable
private fun Check(name: String, on: Boolean, club: Club? = null, bold: Boolean = false, onChange: (Boolean) -> Unit) = Item({ onChange(!on) }) {
    Checkbox(on, onChange, Modifier.size(28.dp).semantics { contentDescription = name }, colors = CheckboxDefaults.colors(checkedColor = pal.home, checkmarkColor = pal.card, uncheckedColor = pal.soft))
    if (club != null) Shirt(club); Text(name, Modifier.weight(1f), fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal)
}

/* ---------- Photos and videos ---------- */

private val YT = Regex("(?:youtu\\.be/|v=|embed/|shorts/)([\\w-]{11})")

@Composable
fun MediaList(list: List<Media>, none: String, sub: (Media) -> String? = { null }) {
    val ctx = LocalContext.current
    if (list.isEmpty()) { Note("No photos or videos yet", none); return }
    list.forEach { m ->
        val yt = m.video?.let { YT.find(it)?.groupValues?.get(1) }; val video = m.video?.startsWith("https://") == true
        val img = m.image?.takeIf { it.startsWith("https://") } ?: yt?.let { "https://i.ytimg.com/vi/$it/hqdefault.jpg" }
        Box1(Modifier.padding(bottom = 14.dp).then(if (video) Modifier.clickable { openLink(ctx, m.video!!) } else Modifier)) {
            if (img != null) Box(Modifier.fillMaxWidth().aspectRatio(16 / 9f).background(pal.board), Alignment.Center) { WebImage(img, Modifier.fillMaxSize(), ContentScale.Crop); if (video) Text("▶", color = Color.White, fontSize = 40.sp) }
            Column(Modifier.padding(13.dp)) { B(m.title); Soft((sub(m) ?: if (video) "Video" else "News") + if (m.at.isNotEmpty()) " · " + fmt(m.at, "d MMM") else "") }
        }
    }
}
