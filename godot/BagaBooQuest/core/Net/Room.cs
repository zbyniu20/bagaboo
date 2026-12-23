using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Net
{
    /// <summary>Events: pewny i po kolei. State i Voice: bez powtórek, stare pakiety przepadają.</summary>
    public enum Channel { Events, State, Voice }
    public interface ILink { string Id { get; } bool Open { get; } void Send(Channel channel, byte[] data); void Close(); Action<Channel, byte[]> Received { get; set; } Action Closed { get; set; } }
    /// <summary>Transport. Powody niepowodzenia: "taken" (kod zajęty), "server", "nohost", "direct", inne.</summary>
    public interface ITransport { string MyId { get; } void Host(string roomId, Action opened, Action<ILink> guest, Action<string> failed); void Join(string roomId, Action<string> stage, Action<ILink> opened, Action<string> failed); void Close(); }

    public sealed class RoomPlayer
    {
        public int Slot; public string Id, Name; public JObject Look; public string Place = ""; public PlayerState State; public bool Muted; public double Seen; public bool IsHost => Slot == 0;
        /// <summary>Nick potwierdzony podpisem (zna go tylko gospodarz) i ranga, która z niego wynika.</summary>
        public string Proven; public Rank Rank;
        internal ILink Link; internal Bucket States, Voices, Shares; internal bool Invisible; internal double StaffUntil, Spoke = -9, Scared = -9; internal readonly Dictionary<int, double> SentAt = new Dictionary<int, double>(); internal readonly HashSet<int> Mutes = new HashSet<int>(); internal ushort Seq; internal bool HasSeq;
    }
    /// <summary>Zalogowany gracz: potwierdzony nick albo null. Dowód powstaje na urządzeniu (klucz ekipy) albo na serwerze kont, więc przychodzi później; null = nie udało się.</summary>
    public interface IIdentity { string Nick { get; } void Prove(string audience, string nonce, Action<string> done); }
    public sealed class Report { public string From, Target, Reason; public DateTime At; }

    /// <summary>
    /// Pokój: 1 gospodarz i 29 gości (core/network.js). Gospodarz rozdaje miejsca, przekazuje pozy, głos i zdarzenia i nie ufa żadnej wiadomości gościa:
    /// gość nie wybiera sobie numeru, nie wysyła zdarzeń za innych i nie wejdzie pod nickiem ekipy bez podpisanego dowodu. Ranga gracza wynika tylko z dowodu, a każdą karę wykonuje gospodarz po sprawdzeniu rangi. Klasa nie zna sieci ani silnika.
    /// </summary>
    public sealed partial class Room
    {
        public enum Modes { Solo, Host, Guest }
        /// <summary>Osobny od pokojów gry WWW: inny protokół, więc nikt nie wejdzie przez pomyłkę do cudzego pokoju.</summary>
        public const string Prefix = "bagaboo-q3-v2-"; public const int Version = 2, MaxGuests = 29, MaxVoices = 6, SmallRoom = 9, MaxPacket = 26, HostUpload = 450000, MaxEvent = 60000; public const double SendEvery = 1 / 30.0, SendEveryBig = 1 / 20.0, ProofWait = 8, SendOutWait = 20, GoobyEvery = 3.2, HelloWait = 10, HostSilence = 10, GuestSilence = 30, MigrateDelay = .8, MigrateStep = 5, MigrateRetry = 2.5, MigrateGiveUp = 90;   // serwer zwalnia kod po nagle zgaszonych goglach dopiero po 60 s
        public static string CleanCode(string c) => new string((c ?? "").ToUpperInvariant().Where(q => (q >= 'A' && q <= 'Z') || (q >= '0' && q <= '9')).Take(12).ToArray());

        public Modes Mode { get; private set; } public string Code { get; private set; } = ""; public string Status { get; private set; } = "Playing solo."; public bool Busy { get; private set; } public bool Migrating { get; private set; } public int MySlot { get; private set; }
        public readonly SortedDictionary<int, RoomPlayer> Players = new SortedDictionary<int, RoomPlayer>();   // pozostali gracze, bez nas
        public readonly List<Report> Reports = new List<Report>();
        public Action<string> Toast = _ => { }; public Action Changed = () => { };
        /// <summary>Zdarzenie poziomu: (dane, numer nadawcy). U gościa nadawcą jest zawsze gospodarz.</summary>
        public Action<JObject, int> LevelEvent = (_, __) => { }; public Action<int, byte[]> Voice = (_, __) => { };
        /// <summary>Zaproszenie od admina: "staff" albo "lobby".</summary>
        public Action<string> Invited = _ => { }; public Action Gooby = () => { };
        public IIdentity Identity; public HostBook Book = new HostBook(); public Proof.Keys Keys = Proof.Real; public Func<long> Clock = () => DateTimeOffset.UtcNow.ToUnixTimeSeconds(); public Func<string> Nonce = () => Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
        public Rank MyRank => Staff.RankOf(Identity?.Nick);
        public bool StaffPass { get; private set; } public bool MayEnterStaff => MyRank != Rank.Player || StaffPass;
        /// <summary>Bany gospodarza: nick i koniec (sekundy). Gość z rangą admina dostaje je na prośbę.</summary>
        public Dictionary<string, long> Bans => Mode == Modes.Guest ? hostBans : Book.Bans; Dictionary<string, long> hostBans = new Dictionary<string, long>(); bool invisible; double proveBy, spoke = -9; string myNonce;
        readonly ITransport net; readonly Func<double> now; readonly ISet<string> reserved; readonly Func<JObject> look; readonly HashSet<string> removed = new HashSet<string>(); readonly List<(ILink link, double until)> waiting = new List<(ILink, double)>();
        ILink host; string place = ""; (string level, JObject data)? follow; PlayerState mine; double nextSend, migrateFrom, migrateNext; int migrateRank, session; ushort seq; double heard;

        /// <param name="reserved">Nicki ekipy (małe litery): bez potwierdzonego konta nikt nie wejdzie pod takim nickiem.</param>
        public Room(ITransport net, Func<double> now, ISet<string> reserved, Func<JObject> look) { this.net = net; this.now = now; this.reserved = reserved; this.look = look; }

        // ---------- WEJŚCIE I WYJŚCIE ----------
        void Say(string s) { Status = s; Changed(); }
        void Reset() { session++; foreach (var p in Players.Values) Shut(p.Link); foreach (var w in waiting) Shut(w.link); waiting.Clear(); Players.Clear(); Shut(host); host = null; StaffPass = false; proveBy = 0; hostBans = new Dictionary<string, long>(); ResetInvites(); net.Close(); Mode = Modes.Solo; Busy = false; MySlot = 0; }
        static void Shut(ILink l) { if (l == null) return; l.Closed = null; l.Received = null; l.Close(); }
        public void Leave(string why = "Playing solo.") { Migrating = false; if (Mode == Modes.Host) All(new JObject { ["t"] = "bye", ["why"] = "host" }); Reset(); Say(why); }
        JObject MyLook() { var l = PlayerState.CleanProfile(look()) ?? new JObject(); l["name"] = Identity?.Nick ?? CleanName((string)l["name"]); return l; }
        static string CleanName(string s) { s = new string((s ?? "").Where(c => !char.IsControl(c)).ToArray()).Trim(); return s.Length == 0 ? "Guest" : PlayerState.Cut(s, 16); }
        bool Reserved(string name) => Staff.Low(name) == Staff.Low(Staff.Admin) || reserved.Contains(Staff.Low(name));

        public void Host(string code) { Migrating = false; removed.Clear(); StartHost(code, null, null); }
        void StartHost(string code, Action ok, Action fail)
        {
            code = CleanCode(code); if (code == "") { Say("Type a room code first."); return; } if (Blocked()) return;
            Reset(); Busy = true; Code = code; int s = session; Say("Creating room " + code + "...");
            net.Host(Prefix + code, () => { if (s != session) return; Busy = false; Mode = Modes.Host; HostStatus(); ok?.Invoke(); }, l => { if (s == session) Knock(l); }, why =>
            {
                if (s != session) return; bool wasHost = Mode == Modes.Host; if (wasHost && why == "taken") { StartJoin(code, null, null); return; }   // gogle spały, a ktoś przejął pokój: wracamy jako gość
                if (wasHost && why != "server") return; if (wasHost) { Say("Room " + Code + " lost the game server: new players cannot join until you host again."); return; }   // już połączeni grają dalej
                Reset(); Say(why == "taken" ? "Room " + code + " already has a host. Join it as a guest." : Fail(why, code)); fail?.Invoke();
            });
        }
        /// <summary>Nick ekipy bez zalogowania: nie zakładamy pokoju i nie wchodzimy do cudzego.</summary>
        bool Blocked() { if (Identity?.Nick != null || !Reserved((string)MyLook()["name"])) return false; Say("This nickname is reserved for the staff. Sign in or choose another one."); return true; }
        public void Join(string code) { Migrating = false; StartJoin(code, null, null); }
        void StartJoin(string code, Action ok, Action fail)
        {
            code = CleanCode(code); if (code == "") { Say("Type a room code first."); return; }
            Reset(); Busy = true; Code = code; int s = session; Say("Looking for the host of room " + code + "..."); void Failed(string why) { if (s != session) return; Reset(); Say(Fail(why, code)); fail?.Invoke(); }
            net.Join(Prefix + code, stage => { if (s == session && Busy) Say(stage == "host" ? "Connecting to the host..." : "Reaching the room..."); }, l =>
            {
                if (s != session) { Shut(l); return; } host = l; l.Received = (c, d) => { if (s == session) FromHost(c, d, ok); }; l.Closed = () => { if (s != session) return; if (Mode == Modes.Guest) Migrate(); else Failed("direct"); };
                myNonce = Nonce(); Send(l, new JObject { ["t"] = "hello", ["v"] = Version, ["look"] = MyLook(), ["at"] = place, ["n"] = myNonce, ["acc"] = Identity?.Nick != null });
            }, Failed);
        }
        public static string Fail(string why, string code) => why == "nohost" ? "No host is online in room " + code + "." : why == "server" ? "Could not reach the game server. Check your internet connection and try again."
            : why == "direct" ? "The host of room " + code + " is online, but your networks could not connect. Try another Wi-Fi or let the other player host." : "Network error. Playing solo.";
        void HostStatus() => Say("Hosting room " + Code + ". Players: " + (Players.Count + 1) + " of " + (MaxGuests + 1) + ".");

        // ---------- WYSYŁANIE ----------
        static void Send(ILink l, JObject o) { if (l != null && l.Open) l.Send(Channel.Events, Encoding.UTF8.GetBytes(o.ToString(Formatting.None))); }
        void All(JObject o, RoomPlayer but = null) { foreach (var p in Players.Values.ToArray()) if (p != but) Send(p.Link, o); }
        static JObject Read(byte[] d) { if (d == null || d.Length > MaxEvent) return null; try { using (var r = new JsonTextReader(new StringReader(Encoding.UTF8.GetString(d))) { MaxDepth = 16, DateParseHandling = DateParseHandling.None }) return JToken.ReadFrom(r) as JObject; } catch (JsonException) { return null; } }
        static string Str(JToken t, int max) => t != null && t.Type == JTokenType.String ? PlayerState.Cut((string)t, max) : "";
        static int Int(JToken t, int other) => t is JValue v && v.Value is long n && n >= 0 && n < 1000 ? (int)n : other;
        JObject Card(RoomPlayer p, RoomPlayer viewer) => new JObject { ["s"] = p.Slot, ["id"] = p.Id, ["look"] = p.Look, ["at"] = PlaceFor(viewer, p.Slot), ["r"] = (int)p.Rank };
        JObject MyCard(RoomPlayer viewer) => new JObject { ["s"] = 0, ["id"] = net.MyId, ["look"] = MyLook(), ["at"] = PlaceFor(viewer, 0), ["r"] = (int)MyRank };
        /// <summary>Miejsce gracza, jakie wolno znać temu gościowi: niewidzialnego admina widzi tylko admin.</summary>
        string PlaceFor(RoomPlayer viewer, int slot) { var p = slot == 0 ? null : Players[slot]; return (p?.Invisible ?? invisible) && viewer.Rank != Rank.Admin ? "?" : p?.Place ?? place; }
        void TellPlace(int slot) { foreach (var v in Players.Values) if (v.Slot != slot) Send(v.Link, new JObject { ["t"] = "at", ["s"] = slot, ["at"] = PlaceFor(v, slot) }); }

        /// <summary>Miejsce, w którym jesteśmy ("poziom" albo "poziom-ziarno"): widać tylko graczy w tym samym miejscu.</summary>
        public void SetPlace(string p) { place = PlayerState.Cut(p, 40); if (Mode == Modes.Host) TellPlace(0); else if (Mode == Modes.Guest) Send(host, new JObject { ["t"] = "at", ["at"] = place }); }
        public void LookChanged() { if (Mode == Modes.Host) All(new JObject { ["t"] = "look", ["s"] = 0, ["look"] = MyLook() }); else if (Mode == Modes.Guest) Send(host, new JObject { ["t"] = "look", ["look"] = MyLook() }); }
        /// <summary>Kto prowadzi rundę w naszym miejscu: gospodarz, a gdy go tam nie ma, obecny gracz o najniższym numerze. Niewidzialny admin nie prowadzi.</summary>
        public int Leader => LeaderOf(place, MySlot);
        int LeaderOf(string at, int alone) { int first = place == at && !invisible ? MySlot : int.MaxValue; foreach (var p in Players.Values) if (p.Place == at && !p.Invisible && p.Slot < first) first = p.Slot; return first == int.MaxValue ? alone : first; }
        /// <summary>Zdarzenie gościa: prowadzący mówi do wszystkich w swoim miejscu, pozostali tylko do prowadzącego. Nadawcę wpisuje gospodarz.</summary>
        void Share(RoomPlayer from, JObject d)
        {
            int lead = LeaderOf(from.Place, 0); if (place == from.Place && (lead == 0 || lead == from.Slot)) LevelEvent(d, from.Slot); if (lead == 0 || !from.Shares.Take(now())) return;
            var m = new JObject { ["t"] = "lvl", ["at"] = from.Place, ["s"] = from.Slot, ["d"] = d }; foreach (var p in Players.Values) if (p != from && p.Place == from.Place && (lead == from.Slot || p.Slot == lead)) Send(p.Link, m);
        }
        /// <summary>Zdarzenie poziomu: od prowadzącego do wszystkich w tym samym miejscu, od pozostałych tylko do niego.</summary>
        public void SendLevel(JObject data, int only = -1)
        {
            var m = new JObject { ["t"] = "lvl", ["at"] = place, ["d"] = data }; if (Mode == Modes.Guest) Send(host, m); else if (Mode == Modes.Host) foreach (var p in Players.Values) if (p.Place == place && (only < 0 || p.Slot == only)) Send(p.Link, m);
        }
        public void SetState(PlayerState s) => mine = s;
        public void SendVoice(byte[] frame)
        {
            if (frame.Length > 400) return; var d = new byte[frame.Length + 1]; Buffer.BlockCopy(frame, 0, d, 1, frame.Length);
            if (Mode == Modes.Guest && host.Open) host.Send(Channel.Voice, d); else if (Mode == Modes.Host) { spoke = now(); Relay(0, d); }
        }
        // ---------- GŁOS ----------
        double SpokeAt(int s) => s == 0 ? spoke : Players[s].Spoke;
        /// <summary>Jak daleko słuchacz ma do mówiącego; gracze z innych miejsc są na końcu kolejki.</summary>
        double VoiceGap(int listener, int speaker)
        {
            PlayerState a = listener == 0 ? mine : Players[listener].State, b = speaker == 0 ? mine : Players[speaker].State; return (listener == 0 ? place : Players[listener].Place) != (speaker == 0 ? place : Players[speaker].Place) ? 9999 : a == null || b == null ? 5000 : a.Gap(b);
        }
        /// <summary>Gdy naraz mówi więcej niż 6 osób, każdy słyszy 6 najbliższych: więcej i tak nie da się zrozumieć, a gospodarz nie wysyła 29 głosów do 29 osób.</summary>
        bool Audible(int listener, int speaker)
        {
            double t = now(), mineGap = -1; int nearer = 0; foreach (int s in Players.Keys.Append(0)) { if (s == speaker || s == listener || t - SpokeAt(s) > .5) continue; if (mineGap < 0) mineGap = VoiceGap(listener, speaker); double g = VoiceGap(listener, s); if (g < mineGap || (g == mineGap && s < speaker)) nearer++; } return nearer < MaxVoices;
        }
        void Relay(int from, byte[] d) { foreach (var o in Players.Values) if (o.Slot != from && o.Link.Open && !o.Mutes.Contains(from) && Audible(o.Slot, from)) o.Link.Send(Channel.Voice, d); }

        // ---------- GOSPODARZ ----------
        void Knock(ILink l)
        {
            if (waiting.Count > MaxGuests) { Shut(l); return; } waiting.Add((l, now() + HelloWait)); l.Closed = () => waiting.RemoveAll(w => w.link == l);
            JObject hello = null; string asked = null; void Enter(string nick) { waiting.RemoveAll(w => w.link == l); Welcome(l, hello, nick); }
            l.Received = (c, d) =>
            {
                if (c != Channel.Events) return; var m = Read(d); if (m == null) return; string t = Str(m["t"], 16);
                if (t == "hello" && hello == null) { hello = m; if (Int(m["v"], -1) != Version || !(m["acc"] is JValue { Value: true })) { Enter(null); return; } asked = Nonce(); Send(l, new JObject { ["t"] = "prove", ["n"] = asked }); }   // zalogowany: najpierw dowód, potem miejsce
                else if (t == "proof" && asked != null) Enter(Proof.Verify(Str(m["p"], 2000), Prefix + Code, asked, Clock(), Keys));
            };
        }
        void Refuse(ILink l, string why, long until = 0) { l.Received = null; l.Closed = null; Send(l, new JObject { ["t"] = "bye", ["why"] = why, ["until"] = until }); closing.Add((l, now() + .5)); }
        readonly List<(ILink link, double at)> closing = new List<(ILink, double)>();   // chwila na dostarczenie powodu
        void Welcome(ILink l, JObject m, string proven)
        {
            if (Int(m["v"], -1) != Version) { Refuse(l, "version"); return; } if (Players.Count >= MaxGuests) { Refuse(l, "full"); return; }
            var look = PlayerState.CleanProfile(m["look"]) ?? new JObject(); string name = CleanName((string)(look["name"]?.Type == JTokenType.String ? look["name"] : null)); if (proven != null) name = proven; look["name"] = name; if (proven == null && Reserved(name)) { Refuse(l, "reserved"); return; } var rank = Staff.RankOf(proven);
            if (rank != Rank.Admin) { long until = Book.BannedUntil(name, Clock()); if (until > 0) { Refuse(l, "banned", until); return; } if (removed.Contains(Staff.Low(name))) { Refuse(l, "removed"); return; } }
            int slot = Enumerable.Range(1, MaxGuests).First(i => !Players.ContainsKey(i)); double t = now(); var p = new RoomPlayer { Slot = slot, Id = PlayerState.Cut(l.Id, 80), Name = name, Look = look, Place = Str(m["at"], 40), Link = l, States = new Bucket(120, 200, t), Voices = new Bucket(75, 150, t), Shares = new Bucket(40, 80, t), Seen = t, Proven = proven, Rank = rank };
            bool lost = p.Place == "staff" && rank == Rank.Player; if (lost) p.Place = "";   // zaproszenie do Staff room nie przechodzi do nowego gospodarza
            Players[slot] = p; var list = new JArray { MyCard(p) }; foreach (var q in Players.Values) if (q != p) list.Add(Card(q, p)); l.Received = (c, d) => FromGuest(p, c, d); l.Closed = () => Gone(p);
            var hi = new JObject { ["t"] = "welcome", ["s"] = slot, ["players"] = list }; Send(l, hi); if (Identity?.Nick != null) Identity.Prove("H:" + Prefix + Code, Str(m["n"], 100), proof => Send(l, new JObject { ["t"] = "hostproof", ["p"] = proof })); if (lost) Send(l, new JObject { ["t"] = "invite", ["level"] = "lobby" }); if (follow != null && follow.Value.level != "lobby") due.Add(slot); foreach (var q in Players.Values) if (q != p) Send(q.Link, new JObject { ["t"] = "join", ["p"] = Card(p, q) }); HostStatus(); Toast(name + " joined");
        }
        void Gone(RoomPlayer p) { if (!Players.TryGetValue(p.Slot, out var q) || q != p) return; Players.Remove(p.Slot); ForgetInvites(p.Slot); foreach (var o in Players.Values) { o.Mutes.Remove(p.Slot); o.SentAt.Remove(p.Slot); } All(new JObject { ["t"] = "left", ["s"] = p.Slot }); HostStatus(); Toast(p.Name + " left"); }
        void FromGuest(RoomPlayer p, Channel c, byte[] d)
        {
            double t = now(); p.Seen = t;
            if (c == Channel.State) { if (p.States.Take(t) && d.Length == PlayerState.Size + 2) using (var r = new BinaryReader(new MemoryStream(d))) if (Fresh(p, r.ReadUInt16())) { var st = PlayerState.Read(r); if (st == null) return; if (p.Rank != Rank.Admin) { st.Tool = Tool.None; st.Scale = 1; } p.State = st; } return; }   // młotek i rozmiar tylko dla admina
            if (c == Channel.Voice) { if (!p.Voices.Take(t) || d.Length < 2 || d.Length > 401) return; d[0] = (byte)p.Slot; p.Spoke = t; Relay(p.Slot, d); if (Audible(0, p.Slot)) Hear(p, d); return; }
            var m = Read(d); if (m == null) return;
            switch (Str(m["t"], 16))
            {
                case "at": p.Place = Str(m["at"], 40); if (p.Place == "staff" && p.Rank == Rank.Player && p.StaffUntil < t) { Intruder(p); break; } TellPlace(p.Slot); break;
                case "look": var look = PlayerState.CleanProfile(m["look"]); if (look == null) break; look["name"] = p.Name; p.Look = look; All(new JObject { ["t"] = "look", ["s"] = p.Slot, ["look"] = look }, p); Changed(); break;   // nick ustala się przy wejściu
                case "mod": Perform(p.Rank, p.Name, Str(m["a"], 16), Int(m["s"], -1), m["x"]); if (p.Rank == Rank.Admin && Str(m["a"], 16) is "bans" or "unban" or "ban") Send(p.Link, new JObject { ["t"] = "bans", ["l"] = JObject.FromObject(Book.Bans) }); break;
                case "hide": if (p.Rank == Rank.Admin) { p.Invisible = m["on"] is JValue { Value: true }; TellPlace(p.Slot); } break;
                case "lvl": if (m["d"] is JObject o && Str(m["at"], 40) == p.Place) Share(p, o); break;
                case "call": Ask(p.Slot, Int(m["s"], -1), Str(m["level"], 24), m["data"] as JObject, false); break;
                case "answer": Settle(p.Slot, Int(m["id"], 0), Str(m["r"], 8) is "yes" or "skip" or "late" ? Str(m["r"], 8) : "no"); break;
                case "mute": int s = Int(m["s"], -1); if (s < 0 || s > MaxGuests || s == p.Slot) break; if (m["on"]?.Type == JTokenType.Boolean && (bool)m["on"]) p.Mutes.Add(s); else p.Mutes.Remove(s); break;
                case "report": int who = Int(m["s"], -1); string target = who == 0 ? "the host" : Players.TryGetValue(who, out var q) ? q.Name : null; if (target != null) AddReport(p.Name, target, Str(m["why"], 24)); break;
            }
        }
        static bool Fresh(RoomPlayer p, ushort n) { if (p.HasSeq && (short)(n - p.Seq) <= 0) return false; p.Seq = n; p.HasSeq = true; return true; }
        void Hear(RoomPlayer p, byte[] d) { if (p.Muted) return; var f = new byte[d.Length - 1]; Buffer.BlockCopy(d, 1, f, 0, f.Length); Voice(p.Slot, f); }
        void AddReport(string from, string target, string why) { Reports.Add(new Report { From = from, Target = target, Reason = why, At = DateTime.Now }); if (Reports.Count > 50) Reports.RemoveAt(0); Toast("New report from " + from); Changed(); }
        /// <summary>Gospodarz usuwa gracza: do końca tego pokoju nie wróci pod tym samym nickiem.</summary>
        public void Kick(int slot) { if (Mode != Modes.Host || !Players.TryGetValue(slot, out var p)) return; removed.Add(Staff.Low(p.Name)); Throw(p, "removed", "Removed " + p.Name + " from the room."); }
        void Throw(RoomPlayer p, string why, string say, long until = 0) { Gone(p); Refuse(p.Link, why, until); Say(say); }

        // ---------- EKIPA ----------
        /// <summary>Do Staff room wszedł ktoś bez rangi. Bez zaproszenia da się to zrobić tylko zmienioną grą: ban na tydzień. Komu zaproszenie wygasło, ten tylko wypada z pokoju.</summary>
        void Intruder(RoomPlayer p)
        {
            if (p.StaffUntil > 0) { Throw(p, "kick", p.Name + " stayed in the staff room and was sent away."); return; } long until = Clock() + HostBook.Week; Book.Ban(p.Name, until); Throw(p, "cheater", p.Name + " broke into the staff room: one-week ban.", until);
        }
        /// <summary>Prośba admina: kick (może wrócić), ban (dzień), unban, invite ("staff" albo "lobby"), gooby, bans. Gospodarz wykonuje ją sam, gość prosi gospodarza, który sprawdza jego rangę.</summary>
        public void Act(string action, int slot, JToken extra = null)
        {
            if (Mode == Modes.Host) Perform(MyRank, (string)MyLook()["name"], action, slot, extra); else if (Mode == Modes.Guest) Send(host, new JObject { ["t"] = "mod", ["a"] = action, ["s"] = slot, ["x"] = extra }); Changed();
        }
        void Perform(Rank by, string byName, string action, int slot, JToken extra)
        {
            if (by != Rank.Admin) return; if (action == "unban") { Book.Unban(Str(extra, 16)); return; } double t = now();
            if (slot == 0) { if (action == "gooby") Gooby(); else if (action == "invite") GotInvite(Str(extra, 16)); return; }   // sam gospodarz
            if (!Players.TryGetValue(slot, out var p)) return; switch (action)
            {
                case "gooby": if (t - p.Scared >= GoobyEvery) { p.Scared = t; Send(p.Link, new JObject { ["t"] = "gooby" }); } break;
                case "kick": if (p.Rank != Rank.Admin) Throw(p, "kick", p.Name + " was kicked by " + byName + ". They can come back."); break;
                case "ban": if (p.Rank != Rank.Admin) { long until = Clock() + HostBook.Day; Book.Ban(p.Name, until); Throw(p, "banned", p.Name + " was banned for one day by " + byName + ".", until); } break;
                case "invite": bool staff = Str(extra, 16) == "staff"; if (staff) p.StaffUntil = double.MaxValue; else if (p.StaffUntil > 0) p.StaffUntil = t + SendOutWait; Send(p.Link, new JObject { ["t"] = "invite", ["level"] = staff ? "staff" : "lobby" }); break;
            }
        }
        void GotInvite(string level) { if (level != "staff" && level != "lobby") return; StaffPass = level == "staff"; Invited(level); }
        /// <summary>Niewidzialność admina: gospodarz przestaje mówić innym, gdzie jest.</summary>
        public void Hide(bool on) { if (MyRank != Rank.Admin) on = false; if (on == invisible) return; invisible = on; if (Mode == Modes.Host) TellPlace(0); else if (Mode == Modes.Guest) Send(host, new JObject { ["t"] = "hide", ["on"] = on }); }

        // ---------- GOŚĆ ----------
        void FromHost(Channel c, byte[] d, Action ok)
        {
            heard = now(); if (c == Channel.State)
            {
                if (d.Length < 3 || Mode != Modes.Guest) return; using (var r = new BinaryReader(new MemoryStream(d)))
                { ushort n = r.ReadUInt16(); if (!Players.TryGetValue(0, out var h) || !Fresh(h, n)) return; int k = r.ReadByte(); if (k > MaxPacket || d.Length != 3 + k * (PlayerState.Size + 1)) return; while (k-- > 0) { int s = r.ReadByte(); var st = PlayerState.Read(r); if (st != null && Players.TryGetValue(s, out var p)) { p.State = st; p.Seen = now(); } } } return;
            }
            if (c == Channel.Voice) { if (d.Length > 1 && d.Length <= 401 && Players.TryGetValue(d[0], out var p)) Hear(p, d); return; }
            var m = Read(d); if (m == null) return; string t = Str(m["t"], 16); if (Mode != Modes.Guest && t != "welcome" && t != "bye" && t != "prove") return;
            switch (t)
            {
                case "prove": { int s = session; var to = host; void Answer(string proof) { if (s == session) Send(to, new JObject { ["t"] = "proof", ["p"] = proof }); } if (Identity?.Nick == null) Answer(null); else Identity.Prove(Prefix + Code, Str(m["n"], 100), Answer); break; }
                case "hostproof": { string nick = Proof.Verify(Str(m["p"], 2000), "H:" + Prefix + Code, myNonce, Clock(), Keys); if (nick == null || !Players.TryGetValue(0, out var h0) || Staff.Low(nick) != Staff.Low(h0.Name)) break; h0.Proven = nick; proveBy = 0; if (Staff.RankOf(nick) == Rank.Admin) h0.Rank = Rank.Admin; Changed(); break; }
                case "invite": GotInvite(Str(m["level"], 16)); break;
                case "gooby": Gooby(); break;
                case "bans": if (m["l"] is JObject bans) { hostBans = bans.Properties().Take(100).Where(q => q.Value is JValue { Value: long _ }).ToDictionary(q => PlayerState.Cut(q.Name, 16), q => (long)q.Value); Changed(); } break;
                case "welcome":
                    if (Mode == Modes.Guest || !(m["players"] is JArray list)) break; MySlot = Int(m["s"], 1); foreach (var q in list.OfType<JObject>().Take(MaxGuests + 1)) Add(q); if (!Players.TryGetValue(0, out var h)) { Leave("Network error. Playing solo."); break; }
                    if (Reserved(h.Name)) proveBy = now() + ProofWait; if (h.Rank == Rank.Admin) h.Rank = Rank.Player;   // gospodarz z nickiem ekipy musi go udowodnić, zanim zobaczymy jego rangę
                    Busy = false; Mode = Modes.Guest; heard = now(); Say("Joined room " + Code + "."); Toast("Joined room " + Code); ok?.Invoke(); break;
                case "join": if (m["p"] is JObject card) { var p = Add(card); if (p != null) Toast(p.Name + " joined"); Changed(); } break;
                case "left": { int s = Int(m["s"], -1); if (s > 0 && Players.TryGetValue(s, out var p)) { Players.Remove(s); ForgetInvites(s); Toast(p.Name + " left"); Changed(); } break; }
                case "at": { if (Players.TryGetValue(Int(m["s"], -1), out var p)) p.Place = Str(m["at"], 40); break; }
                case "look": { var l = PlayerState.CleanProfile(m["look"]); if (l != null && Players.TryGetValue(Int(m["s"], -1), out var p)) { l["name"] = p.Name; p.Look = l; Changed(); } break; }
                case "called": { bool door = m["door"] is JValue { Value: true }; if (Players.TryGetValue(Int(m["s"], door ? 0 : -1), out var p)) Got(new Invite { Id = Int(m["id"], 0), From = p.Name, Level = Str(m["level"], 24), Data = m["data"] as JObject ?? new JObject(), Door = door }); break; }
                case "reply": Reply(Int(m["s"], -1), Str(m["r"], 8), Int(m["n"], 0)); break;
                case "lvl": if (m["d"] is JObject o && Str(m["at"], 40) == place) LevelEvent(o, Int(m["s"], 0)); break;
                case "bye": string why = Str(m["why"], 16); if (why == "host") { if (Mode == Modes.Guest) Migrate(); break; } string text = why == "full" ? "Room " + Code + " is full: 1 host and " + MaxGuests + " guests." : why == "version" ? "The host has a different version of the game. Update both headsets." : why == "reserved" ? "This nickname is reserved for the staff. Sign in or choose another one." : why == "kick" ? "You were kicked from room " + Code + ". You can come back." : why == "banned" ? "You are banned from this host's rooms until " + Until(m["until"]) + "." : why == "cheater" ? "You broke into the staff room. Banned for one week." : "The host removed you from room " + Code + "."; Leave(text); Toast(text); break;
            }
        }
        static string Until(JToken t) => t is JValue { Value: long s } && s > 0 && s < 1L << 36 ? DateTimeOffset.FromUnixTimeSeconds(s).LocalDateTime.ToString("d MMM HH:mm", System.Globalization.CultureInfo.InvariantCulture) : "tomorrow";
        RoomPlayer Add(JObject q)
        {
            int s = Int(q["s"], -1); if (s < 0 || s > MaxGuests || s == MySlot) return null; var look = PlayerState.CleanProfile(q["look"]) ?? new JObject(); string name = CleanName(look["name"]?.Type == JTokenType.String ? (string)look["name"] : null); look["name"] = name;
            return Players[s] = new RoomPlayer { Slot = s, Id = Str(q["id"], 80), Name = name, Look = look, Place = Str(q["at"], 40), Seen = now(), Rank = (Rank)Math.Min(1, Int(q["r"], 0)) };
        }
        public void Mute(int slot) { if (!Players.TryGetValue(slot, out var p)) return; p.Muted = !p.Muted; if (Mode == Modes.Guest) Send(host, new JObject { ["t"] = "mute", ["s"] = slot, ["on"] = p.Muted }); Changed(); }
        public void SendReport(int slot, string why) { if (!Players.TryGetValue(slot, out var p)) return; if (Mode == Modes.Host) AddReport((string)MyLook()["name"], p.Name, why); else { Send(host, new JObject { ["t"] = "report", ["s"] = slot, ["why"] = why }); Toast("Report sent to the host"); } }

        // ---------- ZMIANA GOSPODARZA ----------
        /// <summary>Kolejność kandydatów po id; każdy następny czeka 5 s dłużej. Id gospodarza zależy od kodu, więc nowy po prostu zajmuje zwolnione miejsce.</summary>
        public static int Turn(string me, IEnumerable<string> ids, string oldHost) => ids.Append(me).Where(i => i != oldHost).Distinct().OrderBy(i => i, StringComparer.Ordinal).ToList().IndexOf(me);
        void Migrate() { migrateRank = Turn(net.MyId, Players.Values.Where(p => !p.IsHost).Select(p => p.Id), Prefix + Code); string code = Code; Reset(); Code = code; Migrating = true; migrateFrom = now(); migrateNext = migrateFrom + MigrateDelay; Say("The host left room " + Code + ". Choosing a new host..."); Toast("The host left. Choosing a new host..."); }
        void TryMigrate(double t)
        {
            if (!Migrating || Busy || t < migrateNext || Mode != Modes.Solo) return; if (t - migrateFrom > MigrateGiveUp) { Leave("The host left room " + Code + ". Playing solo."); return; }
            string code = Code; bool myTurn = t - migrateFrom >= migrateRank * MigrateStep; migrateNext = double.MaxValue; void Retry() => migrateNext = now() + MigrateRetry; void Done(string s) { Migrating = false; Toast(s); }
// Kto ma turę, od razu zajmuje kod: gdy ktoś był szybszy (albo stary gospodarz żyje), serwer odmawia i dołączamy do niego
            void Enter() => StartJoin(code, () => Done("Reconnected to room " + code), Retry); if (myTurn) StartHost(code, () => Done("You are the new host of room " + code), Enter); else Enter();
        }

        /// <summary>Co klatkę: wysyłka pozy 30 razy na sekundę, spóźnialscy i zmiana gospodarza.</summary>
        public void Tick()
        {
            double t = now(); TryMigrate(t); if (Mode == Modes.Guest && proveBy > 0 && t > proveBy) Leave("This host uses the staff nickname \"" + Players[0].Name + "\" but could not prove it. You left the room."); else if (Mode == Modes.Guest && t - heard > HostSilence) Migrate(); else if (Mode == Modes.Host) foreach (var p in Players.Values.Where(p => t - p.Seen > GuestSilence).ToArray()) { Gone(p); Shut(p.Link); }
            if (Mode == Modes.Host) TickInvites(t);
            if (Mode == Modes.Host) foreach (var p in Players.Values.Where(p => p.Place == "staff" && p.Rank == Rank.Player && p.StaffUntil < t).ToArray()) Intruder(p);
             foreach (var w in waiting.Where(w => t > w.until).ToArray()) { waiting.Remove(w); Shut(w.link); } foreach (var c in closing.Where(c => t > c.at).ToArray()) { closing.Remove(c); Shut(c.link); }
            if (mine == null || Mode == Modes.Solo || t < nextSend) return; double every = Players.Count > SmallRoom ? SendEveryBig : SendEvery; nextSend = Math.Max(nextSend + every, t - every); seq++;
            using (var ms = new MemoryStream()) using (var w = new BinaryWriter(ms))
            {
                w.Write(seq); if (Mode == Modes.Guest) { mine.Write(w); if (host.Open) host.Send(Channel.State, ms.ToArray()); return; }
                int most = Math.Max(6, Math.Min(MaxPacket, (int)(HostUpload * every / Math.Max(1, Players.Count) / (PlayerState.Size + 1)))); foreach (var p in Players.Values) if (p.Link.Open) p.Link.Send(Channel.State, Pack(p, t, most));
            }
        }
        /// <summary>
        /// Pozy dla jednego gościa: tylko gracze z tego samego miejsca, bliscy w każdej turze, dalsi rzadziej, najwyżej tyle, ile mieści pakiet i łącze gospodarza.
        /// Kto się nie zmieścił, ma pierwszeństwo w następnej turze.
        /// </summary>
        byte[] Pack(RoomPlayer to, double t, int most)
        {
            var list = new List<(double late, int slot, PlayerState state)>(); void Offer(int slot, PlayerState st)
            {
                if (st == null || PlaceFor(to, slot) != to.Place) return; double gap = to.State == null ? 0 : to.State.Gap(st), every = gap < 10 ? .02 : gap < 25 ? .09 : .2, late = (t - (to.SentAt.TryGetValue(slot, out double at) ? at : -9)) / every; if (late >= 1) list.Add((late, slot, st));
            }
            Offer(0, mine); foreach (var p in Players.Values) if (p != to) Offer(p.Slot, p.State); if (list.Count > most) { list.Sort((a, b) => b.late.CompareTo(a.late)); list.RemoveRange(most, list.Count - most); }
            using (var ms = new MemoryStream()) using (var w = new BinaryWriter(ms)) { w.Write(seq); w.Write((byte)list.Count); foreach (var (_, slot, st) in list) { w.Write((byte)slot); st.Write(w); to.SentAt[slot] = t; } return ms.ToArray(); }
        }
    }
}
