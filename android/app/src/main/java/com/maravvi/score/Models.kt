package com.maravvi.score

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.maravvi.core.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import java.time.LocalDate

@Serializable data class Club(val id: Int, val name: String = "Club", val short: String = "", val color: String? = null, val color2: String? = null, val logo: String? = null)
@Serializable data class Match(
    val id: Int, val gw: Int = 0, val home: Int, val away: Int, val kickoff: String, val venue: String? = null, val hs: Int? = null, val `as`: Int? = null,
    val started: Boolean = false, val finished: Boolean = false, val status: String? = null, val elapsed: Int? = null, val synced_at: String? = null,
) {
    val live get() = started && !finished && status !in setOf("PST", "CANC", "ABD")
    val scored get() = started && status !in setOf("PST", "CANC")
    val off get() = OFF[status]
    val day: LocalDate get() = day(kickoff)
    fun has(c: Int) = home == c || away == c
    /** Goals for and against, from this club's side. */
    fun score(c: Int) = if (home == c) (hs ?: 0) to (`as` ?: 0) else (`as` ?: 0) to (hs ?: 0)

    /** The feed gives the minute at its last check; keep counting from there. */
    fun minute(): String {
        if (status == "HT") return "Half-time"
        if (status == "P") return "Penalties"
        off?.let { return it }
        val e = elapsed ?: return "Live"
        val cap = when (status) { "1H" -> 45; "2H" -> 90; "ET" -> 120; else -> return "$e'" }
        val now = e + if (synced_at != null) ((System.currentTimeMillis() - millis(synced_at)) / 60000).coerceAtLeast(0).toInt() else 0
        return if (now > cap) "$cap+'" else "$now'"
    }
    fun state() = if (live) minute() else off ?: if (finished) "Full time" else ""
}
val OFF = mapOf("PST" to "Postponed", "CANC" to "Cancelled", "ABD" to "Abandoned", "SUSP" to "Suspended", "INT" to "Interrupted")

@Serializable data class FormGame(val r: String = "d", val m: Int = 0)
@Serializable data class TableRow(val club: Int, val p: Int = 0, val w: Int = 0, val d: Int = 0, val l: Int = 0, val gf: Int = 0, val ga: Int = 0, val gd: Int = 0, val pts: Int = 0, val form: List<FormGame> = emptyList(), val live: Boolean = false, val pos: Int = 0)
/** Premier League ids start at a billion, so an id alone says which league it belongs to. */
fun isPl(id: Int) = id >= 1_000_000_000

@Serializable data class Home(val league: String = "mw", val late: Boolean = false, val simulated: Boolean = false, val clubs: List<Club> = emptyList(), val matches: List<Match> = emptyList(), val table: List<TableRow> = emptyList(), val tableHome: List<TableRow> = emptyList(), val tableAway: List<TableRow> = emptyList()) {
    private val byId by lazy { clubs.associateBy { it.id } }
    fun club(id: Int) = byId[id] ?: Club(id)
    val pl get() = league == "pl"
    val title get() = if (pl) "English Premier League" else "FDH Bank Premiership"
    /** Places at the top that lead to a continental cup. */
    val top get() = if (pl) 4 else 3
    val over get() = matches.isNotEmpty() && matches.all { it.finished || it.status == "CANC" || it.status == "ABD" }
}

@Serializable data class PlayerStat(val id: Int, val name: String, val pos: String = "", val club: Int = 0, val apps: Int = 0, val minutes: Int = 0, val goals: Int = 0, val assists: Int = 0, val clean_sheets: Int = 0, val saves: Int = 0, val yellow: Int = 0, val red: Int = 0)
@Serializable data class Named(val id: Int, val name: String, val pos: String = "", val club: Int = 0)

@Serializable data class Rating(val total: Double = 0.0, val parts: List<JsonArray> = emptyList())
@Serializable data class Bio(val nationality: String? = null, val height: Int? = null, val age: Int? = null, val value: Double? = null)
@Serializable data class FanBit(val price: Double? = null, val points: Int? = null)
@Serializable data class Figures(val shots: Double? = null, val onTarget: Double? = null, val passes: Double? = null, val passAcc: Double? = null, val keyPasses: Double? = null, val tackles: Double? = null, val interceptions: Double? = null, val duelsWon: Double? = null, val dribbles: Double? = null, val fouls: Double? = null, val offsides: Double? = null, val touches: Double? = null, val distance: Double? = null)
@Serializable data class MatchPlayer(
    val id: Int, val name: String, val pos: String = "", val club: Int = 0, val num: Int? = null, val minutes: Int = 0, val goals: Int = 0, val assists: Int = 0, val conceded: Int = 0, val saves: Int = 0,
    val yellow: Int = 0, val red: Int = 0, val own_goals: Int = 0, val rating: Rating? = null, val fantasy: FanBit? = null, val avg: Double? = null, val bio: Bio? = null, val stats: Figures? = null,
    val heat: List<List<Double>>? = null, val on: Int? = null, val off: Int? = null,
)
@Serializable data class Event(val kind: String = "", val side: String = "", val min: Int? = null, val extra: Int? = null, val pid: Int? = null, val name: String? = null, val assist: Int? = null, val assistName: String? = null, val score: List<Int>? = null, val `in`: Int? = null, val inName: String? = null, val out: Int? = null, val outName: String? = null, val text: String? = null) {
    val goal get() = kind == "goal" || kind == "pen" || kind == "own"
    val at get() = if (min == null) "" else "$min${extra?.takeIf { it > 0 }?.let { "+$it" } ?: ""}'"
}
@Serializable data class Lineup(val rows: List<List<Int>> = emptyList(), val formation: String? = null, val subs: List<Int> = emptyList(), val coach: String? = null, val expected: Boolean = false)
@Serializable data class Lineups(val home: Lineup? = null, val away: Lineup? = null)
@Serializable data class Motm(val id: Int, val final: Boolean = false)
@Serializable data class Absent(val id: Int, val name: String, val pos: String = "", val club: Int = 0, val status: String = "", val chance: Int? = null, val reason: String? = null)
@Serializable data class Scorer(val id: Int, val name: String, val club: Int = 0, val goals: Int = 0)
@Serializable data class Media(val id: Int, val title: String = "", val video: String? = null, val image: String? = null, val at: String = "", val match: Int? = null)
@Serializable data class MatchPage(
    val match: Match, val league: String = "mw", val basic: Boolean = false, val motm: Motm? = null, val simulated: Boolean = false, val players: List<MatchPlayer> = emptyList(), val lineups: Lineups = Lineups(), val events: List<Event> = emptyList(), val half: List<Int>? = null,
    val commentary: List<Event> = emptyList(), val stats: List<JsonArray> = emptyList(), val momentum: List<Double>? = null, val absent: List<Absent> = emptyList(), val scorers: List<Scorer> = emptyList(), val media: List<Media> = emptyList(),
) {
    val pl get() = league == "pl"
    private val byId by lazy { players.associateBy { it.id } }
    fun p(id: Int?) = byId[id]
}
@Serializable data class PollRow(val id: Int, val name: String = "", val votes: Int = 0)
@Serializable data class Poll(val state: String = "none", val closes: String? = null, val total: Int = 0, val mine: Int? = null, val results: List<PollRow>? = null)
@Serializable data class SquadPlayer(val id: Int, val name: String, val pos: String = "", val apps: Int = 0, val goals: Int = 0)

@Serializable data class ProfileHead(val id: Int, val name: String, val pos: String = "", val club: Int = 0, val status: String = "a", val reason: String? = null, val chance: Int? = null)
@Serializable data class Move(val date: String = "", val from: String = "", val to: String = "", val fee: String = "")
@Serializable data class ValuePoint(val value: Double = 0.0)
@Serializable data class Details(val nationality: String = "", val dob: String = "", val height: Int = 0, val foot: String = "", val number: Int? = null, val value: Double = 0.0, val startValue: Double = 0.0, val valueTrail: List<ValuePoint> = emptyList(), val transfers: List<Move> = emptyList())
@Serializable data class Best(val match: Int, val rating: Double)
@Serializable data class Totals(val motm: Int = 0, val apps: Int = 0, val starts: Int = 0, val subApps: Int = 0, val unused: Int = 0, val minutes: Int = 0, val goals: Int = 0, val assists: Int = 0, val yellow: Int = 0, val red: Int = 0, val cleanSheets: Int = 0, val saves: Int = 0, val withStats: Int = 0, val passes: Double? = null, val shots: Double? = null, val tackles: Double? = null, val avg: Double? = null, val best: Best? = null, val potm: Int = 0, val rank: Int? = null, val ranked: Int = 0)
@Serializable data class ProfileMatch(val id: Int, val gw: Int = 0, val kickoff: String, val home: Int, val away: Int, val hs: Int? = null, val `as`: Int? = null, val finished: Boolean = false, val side: String = "home", val state: String = "none", val minutes: Int = 0, val on: Int? = null, val off: Int? = null, val motm: Boolean = false, val rating: Double? = null, val goals: Int = 0, val assists: Int = 0, val yellow: Int = 0, val red: Int = 0, val spot: List<Double>? = null) {
    val opp get() = if (side == "home") away else home
    val own get() = (if (side == "home") hs else `as`) ?: 0
    val their get() = (if (side == "home") `as` else hs) ?: 0
    val res get() = if (own > their) "w" else if (own < their) "l" else "d"
}
@Serializable data class CareerRow(val season: String = "", val club: String = "", val league: String = "", val apps: Int = 0, val goals: Int = 0, val assists: Int = 0, val rating: Double? = null, val current: Boolean = false)
@Serializable data class GwPoints(val gw: Int, val points: Int = 0, val minutes: Int = 0)
@Serializable data class PriceMove(val gw: Int, val old: Double = 0.0, val new: Double = 0.0)
@Serializable data class ProfileFantasy(val price: Double = 0.0, val total: Int = 0, val form: Double = 0.0, val selected: Double = 0.0, val picked: Int = 0, val gameweeks: List<GwPoints> = emptyList(), val prices: List<PriceMove> = emptyList())
@Serializable data class Profile(val simulated: Boolean = false, val player: ProfileHead, val details: Details? = null, val season: String = "", val totals: Totals = Totals(), val attributes: List<JsonArray>? = null, val matches: List<ProfileMatch> = emptyList(), val career: List<CareerRow> = emptyList(), val media: List<Media> = emptyList(), val fantasy: ProfileFantasy = ProfileFantasy())

@Serializable data class FanTeam(val team: String = "", val manager: String = "", val points: Int = 0)
@Serializable data class Deadline(val number: Int = 0, val deadline: String = "")
@Serializable data class FantasyHome(val top: List<FanTeam> = emptyList(), val teams: Int = 0, val next: Deadline? = null)
@Serializable data class PushKey(val key: String = "")

fun JsonArray.text(i: Int) = (getOrNull(i) as? JsonPrimitive)?.contentOrNull ?: ""
fun JsonArray.num(i: Int) = (getOrNull(i) as? JsonPrimitive)?.doubleOrNull ?: 0.0

val POS = mapOf("GK" to "Goalkeeper", "DEF" to "Defender", "MID" to "Midfielder", "FWD" to "Forward")
val STATUS = mapOf("i" to "Injured", "s" to "Suspended", "u" to "Not in the squad", "d" to "Doubtful")
val FLAG = mapOf("Malawi" to "🇲🇼", "Zambia" to "🇿🇲", "Zimbabwe" to "🇿🇼", "Mozambique" to "🇲🇿", "Tanzania" to "🇹🇿", "South Africa" to "🇿🇦", "Nigeria" to "🇳🇬", "DR Congo" to "🇨🇩", "Burundi" to "🇧🇮")

/** The person's own choices, kept on this phone. */
object Mine {
    var clubs by mutableStateOf(emptySet<Int>()); private set
    var league by mutableStateOf("mw"); private set
    fun pick(l: String) { league = l; Net.prefs.edit().putString("league", l).apply() }
    fun load() { league = Net.prefs.getString("league", "mw")!!; clubs = Net.prefs.getString("follow", "")!!.split(',').mapNotNull { it.toIntOrNull() }.toSet() }
    fun set(ids: Set<Int>) { clubs = ids; Net.prefs.edit().putString("follow", ids.joinToString(",")).apply() }
    fun flip(id: Int) = set(if (id in clubs) clubs - id else clubs + id)
}
