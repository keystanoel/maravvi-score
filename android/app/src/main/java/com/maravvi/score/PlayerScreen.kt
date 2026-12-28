package com.maravvi.score

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.maravvi.core.*
import kotlinx.serialization.json.JsonArray
import java.time.LocalDate
import java.time.Period
import kotlin.math.cos
import kotlin.math.sin

private val TABS = listOf("details" to "Details", "matches" to "Matches", "career" to "Career", "season" to "Season", "media" to "Media", "fantasy" to "Fantasy")
private fun age(dob: String) = runCatching { Period.between(LocalDate.parse(dob.take(10)), today()).years }.getOrNull()
private fun date(d: String, p: String) = runCatching { fmt(LocalDate.parse(d.take(10)), p) }.getOrDefault(d)

@Composable
fun PlayerScreen(id: Int) {
    val n = nav; val home = LocalHome.current; val res = rememberRes<Profile>("/player/$id", LocalTick.current); var tab by rememberSaveable { mutableStateOf("details") }
    DataPage(res) { d ->
        val h = home.data ?: Home(); val p = d.player; val c = h.club(p.club)
        item {
            SimNote(d.simulated)
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(pal.board)) {
                Box(Modifier.fillMaxWidth().height(5.dp).background(hex(c.color)))
                Row(Modifier.padding(16.dp), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
                    Box(contentAlignment = Alignment.Center) { Shirt(c, 60.dp, plain = true); d.details?.number?.let { H("$it", 20.sp, Modifier.padding(top = 6.dp), color = if (hex(c.color).let { k -> k.red * .3f + k.green * .59f + k.blue * .11f } > .6f) Color(0xFF12211F) else Color.White) } }
                    Column(Modifier.weight(1f)) {
                        H(p.name, 25.sp, color = Color.White); Text(c.name, Modifier.clickable { n.go("club/${c.id}") }.padding(vertical = 3.dp), color = Color.White, fontWeight = FontWeight.SemiBold)
                        Text(listOfNotNull(POS[p.pos], d.details?.let { "${FLAG[it.nationality] ?: ""} ${age(it.dob)?.let { a -> "$a yrs" } ?: ""}".trim() }).joinToString(" · "), color = Color(0xFFC4D6D3), fontSize = 14.sp)
                    }
                    d.totals.avg?.let { Column(horizontalAlignment = Alignment.CenterHorizontally) { Rate(it, 24); Text("Season\nrating", color = Color(0xFFC4D6D3), fontSize = 11.sp, lineHeight = 13.sp, textAlign = TextAlign.Center) } }
                }
            }
        }
        item { Tabs(TABS, tab) { tab = it }; Spacer(Modifier.height(14.dp)) }
        item(key = tab) { Column { when (tab) { "matches" -> MatchesTab(h, d); "career" -> CareerTab(d); "season" -> SeasonTab(h, d); "media" -> MediaList(d.media, "News that names this player, and highlights of their matches, appear here.") { m -> d.matches.find { it.id == m.match }?.let { "Match highlights · v ${h.club(it.opp).name}" } }; "fantasy" -> FantasyTab(d); else -> DetailsTab(h, d) } } }
    }
}

/* ---------- Details ---------- */

@Composable
private fun DetailsTab(h: Home, d: Profile) {
    val p = d.player; val x = d.details; val n = nav
    val info = buildList { add("Team" to h.club(p.club).name); add("Position" to (POS[p.pos] ?: "")); if (x != null) { add("Nationality" to "${FLAG[x.nationality] ?: ""} ${x.nationality}".trim()); add("Date of birth" to date(x.dob, "d MMM yyyy") + (age(x.dob)?.let { " ($it)" } ?: "")); x.number?.let { add("Shirt number" to "$it") }; add("Height" to "${x.height} cm"); add("Preferred foot" to x.foot) } }
    Box1 { info.chunked(2).forEachIndexed { i, two -> if (i > 0) Line(); Row { two.forEach { (k, v) -> Column(Modifier.weight(1f).padding(horizontal = 14.dp, vertical = 10.dp)) { Soft(k); B(v) } }; if (two.size == 1) Spacer(Modifier.weight(1f)) } } }
    if (x == null) Soft("Nationality, date of birth, height, foot and value are not supplied by the results feed.", Modifier.padding(top = 8.dp))
    if (x != null) {
        val change = x.value - x.startValue; Head("Market value")
        Box1(pad = 14.dp) {
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.Bottom) { H(money(x.value), 30.sp); Text(if (change == 0.0) "No change this season" else "${if (change > 0) "▲" else "▼"} ${money(Math.abs(change))} this season", Modifier.padding(bottom = 4.dp), color = if (change > 0) pal.up else if (change < 0) pal.down else pal.soft, fontWeight = FontWeight.SemiBold) }
            if (x.valueTrail.size > 1) {
                val v = listOf(x.startValue) + x.valueTrail.map { it.value }; val lo = v.min(); val hi = v.max(); val hc = pal.home
                Canvas(Modifier.fillMaxWidth().padding(vertical = 10.dp).height(50.dp)) { val path = Path(); v.forEachIndexed { i, y -> val at = Offset(size.width * i / (v.size - 1), (size.height * (.94 - .88 * (y - lo) / (if (hi > lo) hi - lo else 1.0))).toFloat()); if (i == 0) path.moveTo(at.x, at.y) else path.lineTo(at.x, at.y) }; drawPath(path, hc, style = Stroke(2.dp.toPx())) }
            }
            Soft("Follows the player's average rating over the last five matches: up after good games, down after poor ones.")
        }
    }
    val year = d.matches.filter { it.rating != null && millis(it.kickoff) > System.currentTimeMillis() - 365L * 86_400_000 }.reversed()
    Head("Ratings, last 12 months", if (year.isEmpty()) "" else plural(year.size, "match", "matches")); RatingBars(year)
    Attributes(h, d)
    val spots = d.matches.filter { (it.spot?.size ?: 0) >= 2 }.take(10); Head("Positions, last 10 matches")
    if (spots.isEmpty()) Note("No matches yet", "Positions appear after the first match.") else Box1(pad = 14.dp) {
        val tm = rememberTextMeasurer(); val amber = pal.main; val on = pal.onMain
        Canvas(Modifier.fillMaxWidth().aspectRatio(1.5f).clip(RoundedCornerShape(8.dp)).semantics { contentDescription = "Average positions in the last ${spots.size} matches, attacking to the right" }) {
            sidePitch(); spots.withIndex().reversed().forEach { (i, m) -> val s = m.spot!!; val at = Offset((size.width * (.03 + .94 * s[1] / 100)).toFloat(), (size.height * (.04 + .92 * s[0] / 100)).toFloat()); drawCircle(Color.White, 10.5.dp.toPx(), at); drawCircle(amber, 9.5.dp.toPx(), at); val t = tm.measure("${i + 1}", TextStyle(on, 11.sp, FontWeight.Bold)); drawText(t, topLeft = at - Offset(t.size.width / 2f, t.size.height / 2f)) }
        }
        Soft("Average position in each of the last ${plural(spots.size, "match", "matches")}; 1 is the most recent. Attacking left to right.", Modifier.padding(top = 8.dp))
    }
    if (x != null && x.transfers.isNotEmpty()) { Head("Transfer history"); Rows(x.transfers) { t -> Item { Column(Modifier.weight(1f)) { B(t.to); Soft("from ${t.from} · ${date(t.date, "MMM yyyy")}") }; Soft(t.fee, size = 14.sp, color = pal.ink) } } }
}

/** One bar for each match, oldest on the left. Tap a bar to open the match. */
@Composable
private fun RatingBars(list: List<ProfileMatch>) {
    if (list.isEmpty()) { Note("No ratings yet", "Ratings appear after the first match."); return }
    val n = nav; val avg = list.sumOf { it.rating!! } / list.size; val ink = pal.ink
    Box1(pad = 14.dp) {
        Canvas(Modifier.fillMaxWidth().height(130.dp).pointerInput(list) { detectTapGestures { at -> val w = minOf(size.width.toFloat() / list.size, 40.dp.toPx()); list.getOrNull((at.x / w).toInt())?.let { n.go("match/${it.id}") } } }.semantics { contentDescription = "Match ratings, average ${f2(avg)}" }) {
            val w = minOf(size.width / list.size, 40.dp.toPx()); fun y(r: Double) = (size.height * (1 - (r - 2.6) / 7.6)).toFloat()
            list.forEachIndexed { i, m -> drawRoundRect(rateColor(m.rating!!), Offset(i * w + w * .1f, y(m.rating)), Size(w * .8f, size.height - y(m.rating)), androidx.compose.ui.geometry.CornerRadius(3.dp.toPx())) }
            drawLine(ink, Offset(0f, y(avg)), Offset(size.width, y(avg)), 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f)))
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp), Arrangement.SpaceBetween) { Soft(fmt(list.first().kickoff, "d MMM")); Soft("Average ${f2(avg)} (dashed line)"); Soft(fmt(list.last().kickoff, "d MMM")) }
    }
}

@Composable
private fun Attributes(h: Home, d: Profile) {
    val a = d.attributes; Head("Attribute overview", if (a != null) "This season" else "")
    if (a.isNullOrEmpty()) { Note("No figures yet", "Attributes appear after the first match."); return }
    val all = rememberRes<List<Named>>("/players"); var pick by rememberSaveable { mutableStateOf<Int?>(null) }; val n = nav
    val other = pick?.let { rememberRes<Profile>("/player/$it").data }
    Box1(pad = 14.dp) {
        if (other != null) Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) { Key(pal.home, d.player.name, Modifier.weight(1f, false)); Spacer(Modifier.width(8.dp)); Key(pal.away, other.player.name, Modifier.weight(1f, false)) }
        Radar(a, other?.attributes)
        val opts = all.data.orEmpty().filter { it.id != d.player.id && (it.pos == "GK") == (d.player.pos == "GK") }.sortedBy { h.club(it.club).name }; val clubOf = remember(opts) { opts.associate { it.id to it.club } }
        Pick(opts.map { it.id as Int? to it.name }, pick, Modifier.fillMaxWidth(), if (d.player.pos == "GK") "Compare with a goalkeeper" else "Compare with a player", { h.club(clubOf[it] ?: 0).name }) { pick = it }
        if (other != null) {
            val x = d.totals; val y = other.totals; Spacer(Modifier.height(8.dp))
            Duo("Average rating", x.avg ?: 0.0, y.avg ?: 0.0); Duo("Matches", x.apps.toDouble(), y.apps.toDouble()); Duo("Minutes", x.minutes.toDouble(), y.minutes.toDouble()); Duo("Goals", x.goals.toDouble(), y.goals.toDouble()); Duo("Assists", x.assists.toDouble(), y.assists.toDouble())
            if (d.player.pos == "GK") { Duo("Saves", x.saves.toDouble(), y.saves.toDouble()); Duo("Clean sheets", x.cleanSheets.toDouble(), y.cleanSheets.toDouble()) }
            LinkText("Open ${other.player.name}'s profile") { n.go("player/${other.player.id}") }
        }
    }
}

@Composable
private fun Radar(a: List<JsonArray>, b: List<JsonArray>?) {
    val tm = rememberTextMeasurer(); val line = pal.line; val hc = pal.home; val ac = pal.away; val soft = pal.soft
    Canvas(Modifier.fillMaxWidth().aspectRatio(1.35f).semantics { contentDescription = a.joinToString { "${it.text(0)} ${it.text(1)}" } }) {
        val r = size.height * .36f; val mid = Offset(size.width / 2, size.height * .53f)
        fun at(v: Double, i: Int): Offset { val t = -Math.PI / 2 + i * 2 * Math.PI / a.size; return mid + Offset((cos(t) * v / 100 * r).toFloat(), (sin(t) * v / 100 * r).toFloat()) }
        fun poly(v: List<Double>) = Path().apply { v.forEachIndexed { i, x -> val o = at(x, i); if (i == 0) moveTo(o.x, o.y) else lineTo(o.x, o.y) }; close() }
        listOf(25.0, 50.0, 75.0, 100.0).forEach { g -> drawPath(poly(a.map { g }), line, style = Stroke(1.dp.toPx())) }
        a.indices.forEach { drawLine(line, mid, at(100.0, it), 1.dp.toPx()) }
        b?.let { val q = poly(it.map { x -> x.num(1) }); drawPath(q, ac.copy(alpha = .28f)); drawPath(q, ac, style = Stroke(2.dp.toPx())) }
        val q = poly(a.map { it.num(1) }); drawPath(q, hc.copy(alpha = .3f)); drawPath(q, hc, style = Stroke(2.dp.toPx()))
        a.forEachIndexed { i, x ->
            val name = tm.measure(x.text(0), TextStyle(soft, 12.sp, FontWeight.SemiBold)); val v = tm.measure(x.text(1), TextStyle(hc, 13.sp, FontWeight.Bold)); val w = b?.getOrNull(i)?.let { tm.measure(it.text(1), TextStyle(ac, 13.sp, FontWeight.Bold)) }
            val o = at(122.0, i); val gap = 5.dp.toPx(); val nums = v.size.width + (w?.let { it.size.width + gap } ?: 0f)
            drawText(name, topLeft = Offset((o.x - name.size.width / 2).coerceIn(0f, size.width - name.size.width), o.y - name.size.height)); val left = (o.x - nums / 2).coerceIn(0f, size.width - nums); drawText(v, topLeft = Offset(left, o.y)); if (w != null) drawText(w, topLeft = Offset(left + v.size.width + gap, o.y))
        }
    }
}

/* ---------- Matches ---------- */

@Composable
private fun MatchesTab(h: Home, d: Profile) {
    val n = nav
    if (d.matches.isEmpty()) { Note("No matches yet", "The club's matches appear here once they kick off."); return }
    Rows(d.matches) { x ->
        Row(Modifier.fillMaxWidth().clickable { n.go("match/${x.id}") }.padding(horizontal = 10.dp, vertical = 10.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            Soft("${fmt(x.kickoff, "d MMM")}\nGW ${x.gw}", Modifier.width(46.dp), 12.sp); Shirt(h.club(x.opp), 24.dp)
            Column(Modifier.weight(1f)) {
                B((if (x.side == "home") "v " else "@ ") + h.club(x.opp).name + if (x.motm) " ★" else "", size = 14.sp)
                Soft(when (x.state) { "started" -> if (x.off != null) "Started, off ${x.off}'" else "Started · ${x.minutes}'"; "sub" -> "Came on ${x.on ?: ""}' · ${x.minutes}'"; "unused" -> "On the bench, did not come on"; "out" -> "Not in the squad"; else -> "Did not play" }, size = 12.sp)
                if (x.goals + x.assists + x.yellow + x.red > 0) Row(Modifier.padding(top = 2.dp), Arrangement.spacedBy(4.dp), Alignment.CenterVertically) { if (x.goals > 0) Text("⚽".repeat(x.goals.coerceAtMost(3)), fontSize = 12.sp); if (x.assists > 0) Pill("A" + if (x.assists > 1) "×${x.assists}" else "", pal.home, pal.card); if (x.yellow > 0) YellowCard(); if (x.red > 0) YellowCard(false) }
            }
            Box(Modifier.width(48.dp).clip(RoundedCornerShape(5.dp)).background(if (!x.finished) Color.Transparent else when (x.res) { "w" -> pal.win; "l" -> pal.loss; else -> pal.draw }).padding(vertical = 4.dp), Alignment.Center) { H("${x.own}–${x.their}", 17.sp, color = if (x.finished) Color.White else pal.ink) }
            Box(Modifier.width(34.dp), Alignment.Center) { x.rating?.let { Rate(it) } ?: Soft("–") }
        }
    }
    Soft("Score shown from the player's own club's side." + if (d.simulated) "" else " Bench and squad details appear only when the results feed supplies line-ups.", Modifier.padding(top = 8.dp))
}

/* ---------- Career and season ---------- */

@Composable
private fun CareerTab(d: Profile) {
    val all = d.career; val apps = all.sumOf { it.apps }; val rated = all.filter { it.rating != null }; val avg = if (rated.isEmpty()) null else rated.sumOf { it.rating!! * it.apps } / rated.sumOf { it.apps }.coerceAtLeast(1)
    Nums(listOf("${all.size}" to if (all.size == 1) "Season" else "Seasons", "$apps" to "Matches", "${all.sumOf { it.goals }}" to "Goals", (avg?.let { f2(it) } ?: "–") to "Avg rating"))
    Head("Leagues played in"); Rows(all.groupBy { it.league }.toList()) { (l, s) -> Item { Column { B(l); Soft("${plural(s.size, "season")}, ${plural(s.sumOf { it.apps }, "match", "matches")}, ${plural(s.sumOf { it.goals }, "goal")}") } } }
    Head("Season by season")
    val tint = pal.home.copy(alpha = .15f)
    Box1 { Grid(listOf(Col("Season", 64.dp, true), Col("Club", 0.dp, true), Col("M", 32.dp), Col("G", 32.dp), Col("A", 32.dp), Col("Rating", 50.dp)), all.size, 1, 110.dp, rowColor = { if (all[it].current) tint else Color.Transparent }) { i, c -> val x = all[i]; when (c) { 0 -> B(x.season, size = 13.sp); 1 -> Column { Text(x.club, fontSize = 14.sp, lineHeight = 17.sp); Soft(x.league, size = 11.sp) }; 2 -> Text("${x.apps}"); 3 -> Text("${x.goals}"); 4 -> Text("${x.assists}"); else -> x.rating?.let { Rate(it) } ?: Text("–") } } }
    Soft(if (d.simulated) "Earlier seasons are made up for the simulated season." else "Only this season so far. Earlier seasons appear as they are played.", Modifier.padding(top = 8.dp))
}

@Composable
private fun SeasonTab(h: Home, d: Profile) {
    if (d.career.isEmpty()) { Note("No season yet", "Figures appear after the first match."); return }
    var pick by rememberSaveable { mutableStateOf(0) }; val s = d.career[pick.coerceIn(d.career.indices)]; val t = d.totals; val n = nav
    Chips(d.career.mapIndexed { i, x -> i to x.season }, pick) { pick = it }
    if (!s.current) { Box1(Modifier.padding(bottom = 12.dp), 14.dp) { B(s.club); Soft(s.league) }; Nums(listOf("${s.apps}" to "Matches", "${s.goals}" to "Goals", "${s.assists}" to "Assists", (s.rating?.let { f2(it) } ?: "–") to "Avg rating")); Soft("Only totals are kept for earlier seasons.", Modifier.padding(top = 8.dp)); return }
    Box1 { Item({ t.best?.let { n.go("match/${it.match}") } }) { t.avg?.let { Rate(it, 24) }; Column { B("Average rating ${t.avg?.let { f2(it) } ?: "–"}"); Soft((t.rank?.let { "${ordinal(it)} of ${t.ranked} at ${h.club(d.player.club).name}" } ?: "Not ranked yet") + (t.best?.let { " · best ${f1(it.rating)}" } ?: "")) } } }
    Head("Rating in each match"); RatingBars(d.matches.filter { it.rating != null }.reversed())
    Head("Season figures", s.season)
    Nums(buildList { add("${t.apps}" to "Matches"); add("${t.starts}" to "Started"); add("${t.subApps}" to "As substitute"); add("${t.unused}" to "Unused sub"); add("${t.minutes}" to "Minutes"); add("${t.goals}" to "Goals"); add("${t.assists}" to "Assists"); if (d.player.pos in setOf("GK", "DEF")) add("${t.cleanSheets}" to "Clean sheets"); if (d.player.pos == "GK") add("${t.saves}" to "Saves"); add("${t.yellow}" to "Yellow cards"); add("${t.red}" to "Red cards"); add("${t.motm}" to "Man of the match"); add("${t.potm}" to "Fans' player of the match") }, 3)
    if (t.minutes > 0) {
        val per90 = { v: Double -> f2(v * 90 / t.minutes) }
        Head("Per 90 minutes")
        Nums(buildList {
            add(per90(t.goals.toDouble()) to "Goals"); add(per90(t.assists.toDouble()) to "Assists")
            if (t.withStats > 0) { add(per90(t.shots ?: 0.0) to "Shots"); add(per90(t.passes ?: 0.0) to "Passes"); add(per90(t.tackles ?: 0.0) to "Tackles") }
        }, 3)
    }
}

/* ---------- Fantasy ---------- */

@Composable
private fun FantasyTab(d: Profile) {
    val f = d.fantasy; val p = d.player; val ctx = LocalContext.current
    Nums(listOf("K${f1(f.price)}m" to "Price", "${f.total}" to "Points", num(f.form) to "Form", "${num(f.selected)}%" to "Selected by"), size = 21.sp)
    STATUS[p.status]?.let { Spacer(Modifier.height(12.dp)); Tip("$it. ${p.reason ?: ""}${if (p.status == "d" && p.chance != null) " ${p.chance}% chance of playing." else ""}".trim()) }
    Head("Points per gameweek"); val max = f.gameweeks.maxOfOrNull { it.points }?.coerceAtLeast(1) ?: 1
    if (f.gameweeks.isEmpty()) Note("No points yet", "Points appear after the first gameweek.") else Rows(f.gameweeks.reversed()) { g -> Item { H("GW ${g.gw}", 15.sp, Modifier.width(48.dp), color = pal.soft); Column(Modifier.weight(1f), Arrangement.spacedBy(4.dp)) { Bar(g.points.coerceAtLeast(0).toFloat() / max); Soft("${g.minutes} min", size = 12.sp) }; H("${g.points}", 19.sp) } }
    Head("Price changes")
    if (f.prices.isEmpty()) Box1(pad = 14.dp) { Soft("The price has not changed this season.", size = 14.sp) } else Rows(f.prices.reversed()) { x -> Item { H("GW ${x.gw}", 15.sp, Modifier.width(48.dp), color = pal.soft); Text("K${f1(x.old)}m → K${f1(x.new)}m", Modifier.weight(1f)); Text(if (x.new > x.old) "▲" else "▼", color = if (x.new > x.old) pal.up else pal.down) } }
    Spacer(Modifier.height(16.dp))
    Btn("Pick in Maravvi Fantasy", Modifier.fillMaxWidth(), main = true) { openFantasy(ctx) }
    Soft("Form is the average points over the last three gameweeks. Selected by: share of Fantasy teams with this player in the squad (${f.picked}).", Modifier.padding(top = 10.dp))
}
