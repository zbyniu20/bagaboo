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
        internal ILink Link; internal Bucket States, Voices; internal readonly HashSet<int> Mutes = new HashSet<int>(); internal ushort Seq; internal bool HasSeq;
    }
    public sealed class Report { public string From, Target, Reason; public DateTime At; }

    /// <summary>
    /// Pokój: 1 gospodarz i 9 gości (core/network.js). Gospodarz rozdaje miejsca, przekazuje pozy, głos i zdarzenia i nie ufa żadnej wiadomości gościa:
    /// gość nie wybiera sobie numeru, nie wysyła zdarzeń za innych i nie wejdzie pod nickiem ekipy. Klasa nie zna sieci ani silnika.
    /// </summary>
    public sealed class Room
    {
        public enum Modes { Solo, Host, Guest }
        /// <summary>Osobny od pokojów gry WWW: inny protokół, więc nikt nie wejdzie przez pomyłkę do cudzego pokoju.</summary>
        public const string Prefix = "bagaboo-q3-v1-"; public const int Version = 1, MaxGuests = 9, MaxEvent = 60000; public const double SendEvery = 1 / 30.0, HelloWait = 10, HostSilence = 10, GuestSilence = 30, MigrateDelay = .8, MigrateStep = 5, MigrateRetry = 2.5, MigrateGiveUp = 90;   // serwer zwalnia kod po nagle zgaszonych goglach dopiero po 60 s
        public static string CleanCode(string c) => new string((c ?? "").ToUpperInvariant().Where(q => (q >= 'A' && q <= 'Z') || (q >= '0' && q <= '9')).Take(12).ToArray());

        public Modes Mode { get; private set; } public string Code { get; private set; } = ""; public string Status { get; private set; } = "Playing solo."; public bool Busy { get; private set; } public bool Migrating { get; private set; } public int MySlot { get; private set; }
        public readonly SortedDictionary<int, RoomPlayer> Players = new SortedDictionary<int, RoomPlayer>();   // pozostali gracze, bez nas
        public readonly List<Report> Reports = new List<Report>();
        public Action<string> Toast = _ => { }; public Action Changed = () => { }; public Action<string, JObject> Follow = (_, __) => { };
        /// <summary>Zdarzenie poziomu: (dane, numer nadawcy). U gościa nadawcą jest zawsze gospodarz.</summary>
        public Action<JObject, int> LevelEvent = (_, __) => { }; public Action<int, byte[]> Voice = (_, __) => { };
        readonly ITransport net; readonly Func<double> now; readonly ISet<string> reserved; readonly Func<JObject> look; readonly HashSet<string> removed = new HashSet<string>(); readonly List<(ILink link, double until)> waiting = new List<(ILink, double)>();
        ILink host; string place = ""; (string level, JObject data)? follow; PlayerState mine; double nextSend, migrateFrom, migrateNext; int migrateRank, session; ushort seq; double heard;

        /// <param name="reserved">Nicki ekipy (małe litery): bez potwierdzonego konta nikt nie wejdzie pod takim nickiem.</param>
        public Room(ITransport net, Func<double> now, ISet<string> reserved, Func<JObject> look) { this.net = net; this.now = now; this.reserved = reserved; this.look = look; }

        // ---------- WEJŚCIE I WYJŚCIE ----------
        void Say(string s) { Status = s; Changed(); }
        void Reset() { session++; foreach (var p in Players.Values) Shut(p.Link); foreach (var w in waiting) Shut(w.link); waiting.Clear(); Players.Clear(); Shut(host); host = null; net.Close(); Mode = Modes.Solo; Busy = false; MySlot = 0; }
        static void Shut(ILink l) { if (l == null) return; l.Closed = null; l.Received = null; l.Close(); }
        public void Leave(string why = "Playing solo.") { Migrating = false; if (Mode == Modes.Host) All(new JObject { ["t"] = "bye", ["why"] = "host" }); Reset(); Say(why); }
        JObject MyLook() { var l = PlayerState.CleanProfile(look()) ?? new JObject(); l["name"] = CleanName((string)l["name"]); return l; }
        static string CleanName(string s) { s = new string((s ?? "").Where(c => !char.IsControl(c)).ToArray()).Trim(); return s.Length == 0 ? "Guest" : PlayerState.Cut(s, 16); }
        bool Reserved(string name) => reserved.Contains(name.Trim().ToLowerInvariant());

        public void Host(string code) { Migrating = false; removed.Clear(); StartHost(code, null, null); }
        void StartHost(string code, Action ok, Action fail)
        {
            code = CleanCode(code); if (code == "") { Say("Type a room code first."); return; } if (Reserved((string)MyLook()["name"])) { Say("This nickname is reserved for the staff. Choose another one."); return; }
            Reset(); Busy = true; Code = code; int s = session; Say("Creating room " + code + "...");
            net.Host(Prefix + code, () => { if (s != session) return; Busy = false; Mode = Modes.Host; HostStatus(); ok?.Invoke(); }, l => { if (s == session) Knock(l); }, why =>
            {
                if (s != session) return; bool wasHost = Mode == Modes.Host; if (wasHost && why == "taken") { StartJoin(code, null, null); return; }   // gogle spały, a ktoś przejął pokój: wracamy jako gość
                if (wasHost && why != "server") return; if (wasHost) { Say("Room " + Code + " lost the game server: new players cannot join until you host again."); return; }   // już połączeni grają dalej
                Reset(); Say(why == "taken" ? "Room " + code + " already has a host. Join it as a guest." : Fail(why, code)); fail?.Invoke();
            });
        }
        public void Join(string code) { Migrating = false; StartJoin(code, null, null); }
        void StartJoin(string code, Action ok, Action fail)
        {
            code = CleanCode(code); if (code == "") { Say("Type a room code first."); return; }
            Reset(); Busy = true; Code = code; int s = session; Say("Looking for the host of room " + code + "..."); void Failed(string why) { if (s != session) return; Reset(); Say(Fail(why, code)); fail?.Invoke(); }
            net.Join(Prefix + code, stage => { if (s == session && Busy) Say(stage == "host" ? "Connecting to the host..." : "Reaching the room..."); }, l =>
            {
                if (s != session) { Shut(l); return; } host = l; l.Received = (c, d) => { if (s == session) FromHost(c, d, ok); }; l.Closed = () => { if (s != session) return; if (Mode == Modes.Guest) Migrate(); else Failed("direct"); };
                Send(l, new JObject { ["t"] = "hello", ["v"] = Version, ["look"] = MyLook(), ["at"] = place });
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
        static JObject Card(RoomPlayer p) => new JObject { ["s"] = p.Slot, ["id"] = p.Id, ["look"] = p.Look, ["at"] = p.Place };
        JObject MyCard() => new JObject { ["s"] = 0, ["id"] = net.MyId, ["look"] = MyLook(), ["at"] = place };

        /// <summary>Miejsce, w którym jesteśmy ("poziom" albo "poziom-ziarno"): widać tylko graczy w tym samym miejscu.</summary>
        public void SetPlace(string p) { place = PlayerState.Cut(p, 40); if (Mode == Modes.Host) All(new JObject { ["t"] = "at", ["s"] = 0, ["at"] = place }); else if (Mode == Modes.Guest) Send(host, new JObject { ["t"] = "at", ["at"] = place }); }
        /// <summary>Gospodarz poszedł na inny poziom: goście dostają zaproszenie, także ci, którzy dołączą później.</summary>
        public void Lead(string level, JObject data) { follow = (level, data ?? new JObject()); if (Mode == Modes.Host) All(FollowMessage()); }
        JObject FollowMessage() => new JObject { ["t"] = "follow", ["level"] = follow.Value.level, ["data"] = follow.Value.data };
        public void LookChanged() { if (Mode == Modes.Host) All(new JObject { ["t"] = "look", ["s"] = 0, ["look"] = MyLook() }); else if (Mode == Modes.Guest) Send(host, new JObject { ["t"] = "look", ["look"] = MyLook() }); }
        /// <summary>Zdarzenie poziomu: od gospodarza do wszystkich w tym samym miejscu, od gościa tylko do gospodarza.</summary>
        public void SendLevel(JObject data, int only = -1)
        {
            var m = new JObject { ["t"] = "lvl", ["at"] = place, ["d"] = data }; if (Mode == Modes.Guest) Send(host, m); else if (Mode == Modes.Host) foreach (var p in Players.Values) if (p.Place == place && (only < 0 || p.Slot == only)) Send(p.Link, m);
        }
        public void SetState(PlayerState s) => mine = s;
        public void SendVoice(byte[] frame)
        {
            if (frame.Length > 400) return; var d = new byte[frame.Length + 1]; Buffer.BlockCopy(frame, 0, d, 1, frame.Length);
            if (Mode == Modes.Guest && host.Open) host.Send(Channel.Voice, d); else if (Mode == Modes.Host) foreach (var p in Players.Values) if (p.Link.Open && !p.Mutes.Contains(0)) p.Link.Send(Channel.Voice, d);
        }

        // ---------- GOSPODARZ ----------
        void Knock(ILink l)
        {
            if (waiting.Count >= 12) { Shut(l); return; } waiting.Add((l, now() + HelloWait)); l.Closed = () => waiting.RemoveAll(w => w.link == l);
            l.Received = (c, d) => { if (c != Channel.Events) return; var m = Read(d); if (m == null || Str(m["t"], 16) != "hello") return; waiting.RemoveAll(w => w.link == l); Welcome(l, m); };
        }
        void Refuse(ILink l, string why) { l.Received = null; l.Closed = null; Send(l, new JObject { ["t"] = "bye", ["why"] = why }); closing.Add((l, now() + .5)); }
        readonly List<(ILink link, double at)> closing = new List<(ILink, double)>();   // chwila na dostarczenie powodu
        void Welcome(ILink l, JObject m)
        {
            if (Int(m["v"], -1) != Version) { Refuse(l, "version"); return; } if (Players.Count >= MaxGuests) { Refuse(l, "full"); return; }
            var look = PlayerState.CleanProfile(m["look"]) ?? new JObject(); string name = CleanName((string)(look["name"]?.Type == JTokenType.String ? look["name"] : null)); look["name"] = name; if (Reserved(name)) { Refuse(l, "reserved"); return; } if (removed.Contains(name.ToLowerInvariant())) { Refuse(l, "removed"); return; }
            int slot = Enumerable.Range(1, MaxGuests).First(i => !Players.ContainsKey(i)); double t = now(); var p = new RoomPlayer { Slot = slot, Id = PlayerState.Cut(l.Id, 80), Name = name, Look = look, Place = Str(m["at"], 40), Link = l, States = new Bucket(120, 200, t), Voices = new Bucket(75, 150, t), Seen = t };
            var list = new JArray { MyCard() }; foreach (var q in Players.Values) list.Add(Card(q)); Players[slot] = p; l.Received = (c, d) => FromGuest(p, c, d); l.Closed = () => Gone(p);
            var hi = new JObject { ["t"] = "welcome", ["s"] = slot, ["players"] = list }; Send(l, hi); if (follow != null && follow.Value.level != "lobby") Send(l, FollowMessage()); All(new JObject { ["t"] = "join", ["p"] = Card(p) }, p); HostStatus(); Toast(name + " joined");
        }
        void Gone(RoomPlayer p) { if (!Players.TryGetValue(p.Slot, out var q) || q != p) return; Players.Remove(p.Slot); foreach (var o in Players.Values) o.Mutes.Remove(p.Slot); All(new JObject { ["t"] = "left", ["s"] = p.Slot }); HostStatus(); Toast(p.Name + " left"); }
        void FromGuest(RoomPlayer p, Channel c, byte[] d)
        {
            double t = now(); p.Seen = t;
            if (c == Channel.State) { if (p.States.Take(t) && d.Length == PlayerState.Size + 2) using (var r = new BinaryReader(new MemoryStream(d))) if (Fresh(p, r.ReadUInt16())) p.State = PlayerState.Read(r) ?? p.State; return; }
            if (c == Channel.Voice) { if (!p.Voices.Take(t) || d.Length < 2 || d.Length > 401) return; d[0] = (byte)p.Slot; foreach (var o in Players.Values) if (o != p && o.Link.Open && !o.Mutes.Contains(p.Slot)) o.Link.Send(Channel.Voice, d); Hear(p, d); return; }
            var m = Read(d); if (m == null) return;
            switch (Str(m["t"], 16))
            {
                case "at": p.Place = Str(m["at"], 40); All(new JObject { ["t"] = "at", ["s"] = p.Slot, ["at"] = p.Place }, p); break;
                case "look": var look = PlayerState.CleanProfile(m["look"]); if (look == null) break; look["name"] = p.Name; p.Look = look; All(new JObject { ["t"] = "look", ["s"] = p.Slot, ["look"] = look }, p); Changed(); break;   // nick ustala się przy wejściu
                case "lvl": if (m["d"] is JObject o && Str(m["at"], 40) == place && p.Place == place) LevelEvent(o, p.Slot); break;
                case "mute": int s = Int(m["s"], -1); if (s < 0 || s > MaxGuests || s == p.Slot) break; if (m["on"]?.Type == JTokenType.Boolean && (bool)m["on"]) p.Mutes.Add(s); else p.Mutes.Remove(s); break;
                case "report": int who = Int(m["s"], -1); string target = who == 0 ? "the host" : Players.TryGetValue(who, out var q) ? q.Name : null; if (target != null) AddReport(p.Name, target, Str(m["why"], 24)); break;
            }
        }
        static bool Fresh(RoomPlayer p, ushort n) { if (p.HasSeq && (short)(n - p.Seq) <= 0) return false; p.Seq = n; p.HasSeq = true; return true; }
        void Hear(RoomPlayer p, byte[] d) { if (p.Muted) return; var f = new byte[d.Length - 1]; Buffer.BlockCopy(d, 1, f, 0, f.Length); Voice(p.Slot, f); }
        void AddReport(string from, string target, string why) { Reports.Add(new Report { From = from, Target = target, Reason = why, At = DateTime.Now }); if (Reports.Count > 50) Reports.RemoveAt(0); Toast("New report from " + from); Changed(); }
        /// <summary>Gospodarz usuwa gracza: do końca tego pokoju nie wróci pod tym samym nickiem.</summary>
        public void Kick(int slot) { if (Mode != Modes.Host || !Players.TryGetValue(slot, out var p)) return; removed.Add(p.Name.ToLowerInvariant()); Gone(p); Refuse(p.Link, "kicked"); Say("Removed " + p.Name + " from the room."); }

        // ---------- GOŚĆ ----------
        void FromHost(Channel c, byte[] d, Action ok)
        {
            heard = now(); if (c == Channel.State)
            {
                if (d.Length < 3 || Mode != Modes.Guest) return; using (var r = new BinaryReader(new MemoryStream(d)))
                { ushort n = r.ReadUInt16(); if (!Players.TryGetValue(0, out var h) || !Fresh(h, n)) return; int k = r.ReadByte(); if (d.Length != 3 + k * (PlayerState.Size + 1)) return; while (k-- > 0) { int s = r.ReadByte(); var st = PlayerState.Read(r); if (st != null && Players.TryGetValue(s, out var p)) { p.State = st; p.Seen = now(); } } } return;
            }
            if (c == Channel.Voice) { if (d.Length > 1 && d.Length <= 401 && Players.TryGetValue(d[0], out var p)) Hear(p, d); return; }
            var m = Read(d); if (m == null) return; string t = Str(m["t"], 16); if (Mode != Modes.Guest && t != "welcome" && t != "bye") return;
            switch (t)
            {
                case "welcome":
                    if (Mode == Modes.Guest || !(m["players"] is JArray list)) break; MySlot = Int(m["s"], 1); foreach (var q in list.OfType<JObject>().Take(MaxGuests + 1)) Add(q); if (!Players.TryGetValue(0, out var h)) { Leave("Network error. Playing solo."); break; }
                    if (Reserved(h.Name)) { Leave("This host uses the staff nickname \"" + h.Name + "\" but could not prove it. You left the room."); break; }
                    Busy = false; Mode = Modes.Guest; heard = now(); Say("Joined room " + Code + "."); Toast("Joined room " + Code); ok?.Invoke(); break;
                case "join": if (m["p"] is JObject card) { var p = Add(card); if (p != null) Toast(p.Name + " joined"); Changed(); } break;
                case "left": { int s = Int(m["s"], -1); if (s > 0 && Players.TryGetValue(s, out var p)) { Players.Remove(s); Toast(p.Name + " left"); Changed(); } break; }
                case "at": { if (Players.TryGetValue(Int(m["s"], -1), out var p)) p.Place = Str(m["at"], 40); break; }
                case "look": { var l = PlayerState.CleanProfile(m["look"]); if (l != null && Players.TryGetValue(Int(m["s"], -1), out var p)) { l["name"] = p.Name; p.Look = l; Changed(); } break; }
                case "follow": Follow(Str(m["level"], 24), m["data"] as JObject ?? new JObject()); break;
                case "lvl": if (m["d"] is JObject o && Str(m["at"], 40) == place) LevelEvent(o, 0); break;
                case "bye": string why = Str(m["why"], 16); if (why == "host") { if (Mode == Modes.Guest) Migrate(); break; } string text = why == "full" ? "Room " + Code + " is full: 1 host and 9 guests." : why == "version" ? "The host has a different version of the game. Update both headsets." : why == "reserved" ? "This nickname is reserved for the staff. Choose another one." : "The host removed you from room " + Code + "."; Leave(text); Toast(text); break;
            }
        }
        RoomPlayer Add(JObject q)
        {
            int s = Int(q["s"], -1); if (s < 0 || s > MaxGuests || s == MySlot) return null; var look = PlayerState.CleanProfile(q["look"]) ?? new JObject(); string name = CleanName(look["name"]?.Type == JTokenType.String ? (string)look["name"] : null); look["name"] = name;
            return Players[s] = new RoomPlayer { Slot = s, Id = Str(q["id"], 80), Name = name, Look = look, Place = Str(q["at"], 40), Seen = now() };
        }
        public void Mute(int slot) { if (!Players.TryGetValue(slot, out var p)) return; p.Muted = !p.Muted; if (Mode == Modes.Guest) Send(host, new JObject { ["t"] = "mute", ["s"] = slot, ["on"] = p.Muted }); Changed(); }
        public void SendReport(int slot, string why) { if (!Players.TryGetValue(slot, out var p)) return; if (Mode == Modes.Host) AddReport((string)MyLook()["name"], p.Name, why); else { Send(host, new JObject { ["t"] = "report", ["s"] = slot, ["why"] = why }); Toast("Report sent to the host"); } }

        // ---------- ZMIANA GOSPODARZA ----------
        /// <summary>Kolejność kandydatów po id; każdy następny czeka 5 s dłużej. Id gospodarza zależy od kodu, więc nowy po prostu zajmuje zwolnione miejsce.</summary>
        public static int Rank(string me, IEnumerable<string> ids, string oldHost) => ids.Append(me).Where(i => i != oldHost).Distinct().OrderBy(i => i, StringComparer.Ordinal).ToList().IndexOf(me);
        void Migrate() { migrateRank = Rank(net.MyId, Players.Values.Where(p => !p.IsHost).Select(p => p.Id), Prefix + Code); string code = Code; Reset(); Code = code; Migrating = true; migrateFrom = now(); migrateNext = migrateFrom + MigrateDelay; Say("The host left room " + Code + ". Choosing a new host..."); Toast("The host left. Choosing a new host..."); }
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
            double t = now(); TryMigrate(t); if (Mode == Modes.Guest && t - heard > HostSilence) Migrate(); else if (Mode == Modes.Host) foreach (var p in Players.Values.Where(p => t - p.Seen > GuestSilence).ToArray()) { Gone(p); Shut(p.Link); }
             foreach (var w in waiting.Where(w => t > w.until).ToArray()) { waiting.Remove(w); Shut(w.link); } foreach (var c in closing.Where(c => t > c.at).ToArray()) { closing.Remove(c); Shut(c.link); }
            if (mine == null || Mode == Modes.Solo || t < nextSend) return; nextSend = Math.Max(nextSend + SendEvery, t - SendEvery); seq++;
            using (var ms = new MemoryStream()) using (var w = new BinaryWriter(ms))
            {
                w.Write(seq); if (Mode == Modes.Guest) { mine.Write(w); if (host.Open) host.Send(Channel.State, ms.ToArray()); return; }
                var all = Players.Values.Where(p => p.State != null).ToList(); w.Write((byte)(all.Count + 1)); w.Write((byte)0); mine.Write(w); foreach (var p in all) { w.Write((byte)p.Slot); p.State.Write(w); } var d = ms.ToArray(); foreach (var p in Players.Values) if (p.Link.Open) p.Link.Send(Channel.State, d);
            }
        }
    }
}
