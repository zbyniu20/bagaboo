using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using BagaBoo.Core.Net;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    /// <summary>Kilka gier połączonych siecią w pamięci: te same klasy, które działają w goglach.</summary>
    public partial class RoomTests
    {
        sealed class Net
        {
            public double Time; public bool Offline; public readonly Dictionary<string, Fake> Hosts = new Dictionary<string, Fake>(); public readonly Queue<Action> Mail = new Queue<Action>(); public readonly List<Game> Games = new List<Game>(); int ids;
            public Game Add(string name) { var g = new Game(this, "id" + ids++, name); Games.Add(g); return g; }
            public void Run(double seconds = .2) { for (double end = Time + seconds; Time < end; Time += .01) { foreach (var g in Games) if (!g.Dead) g.Room.Tick(); while (Mail.Count > 0) Mail.Dequeue()(); } }
        }
        sealed class Link : ILink
        {
            public Link Other; public Net Net; public string Id { get; set; } public bool Open { get; set; } = true; public Action<Channel, byte[]> Received { get; set; } public Action Closed { get; set; } public int Sent, Bytes, Largest;
            public void Send(Channel c, byte[] d) { Sent++; Bytes += d.Length; Largest = Math.Max(Largest, d.Length); var copy = (byte[])d.Clone(); Net.Mail.Enqueue(() => { if (Other.Open) Other.Received?.Invoke(c, copy); }); }
            public void Close() { if (!Open) return; Open = false; Net.Mail.Enqueue(() => { if (!Other.Open) return; Other.Open = false; Other.Closed?.Invoke(); }); }
        }
        sealed class Fake : ITransport
        {
            readonly Net net; readonly string own; public string MyId { get; private set; } string hosting; Action<ILink> guest; public readonly List<Link> Links = new List<Link>(); public Fake(Net n, string id) { net = n; own = MyId = id; }
            public void Host(string id, Action opened, Action<ILink> g, Action<string> failed) => net.Mail.Enqueue(() => { if (net.Offline) { failed("server"); return; } if (net.Hosts.ContainsKey(id)) { failed("taken"); return; } net.Hosts[id] = this; hosting = MyId = id; guest = g; this.failed = failed; opened(); });
            public void Join(string id, Action<string> stage, Action<ILink> opened, Action<string> failed) => net.Mail.Enqueue(() =>
            {
                MyId = own; if (net.Offline) { failed("server"); return; } stage("host"); if (!net.Hosts.TryGetValue(id, out var h)) { failed("nohost"); return; } var a = new Link { Net = net, Id = id }; var b = new Link { Net = net, Id = own, Other = a }; a.Other = b; Links.Add(a); h.Links.Add(b); h.guest(b); opened(a);
            });
            public void WakeUp() => failed("taken"); Action<string> failed;
            public void Close() { if (hosting != null && net.Hosts.TryGetValue(hosting, out var me) && me == this) net.Hosts.Remove(hosting); hosting = null; foreach (var l in Links) l.Close(); Links.Clear(); }
        }
        sealed class Game
        {
            public readonly Room Room; public readonly Fake Transport; public readonly List<string> Toasts = new List<string>(), Follows = new List<string>(); public readonly List<(JObject, int)> Events = new List<(JObject, int)>(); public readonly List<(int slot, byte[] data)> Heard = new List<(int, byte[])>(); public readonly List<string> Invites = new List<string>(); public readonly List<Invite> Calls = new List<Invite>(); public int Scares; public bool Dead;
            public Game(Net net, string id, string name)
            {
                Transport = new Fake(net, id); Room = new Room(Transport, () => net.Time, new HashSet<string> { "zbyniu" }, () => new JObject { ["name"] = name, ["color"] = "#336699" }); Room.Toast = Toasts.Add; Room.Called = i => { Calls.Add(i); if (i.Door) Follows.Add(i.Level + ":" + i.Data["seed"]); }; Room.LevelEvent = (d, s) => Events.Add((d, s)); Room.Voice = (s, d) => Heard.Add((s, d)); Room.Invited = Invites.Add; Room.Gooby = () => Scares++; Room.SetPlace("lobby");
            }
            /// <summary>Gogle nagle zgasły: połączenia znikają bez pożegnania.</summary>
            public void Crash() { Dead = true; Transport.Close(); }
        }
        static PlayerState Pose(float x) { var p = new NetPose { X = x, Y = 1.2f, Z = 3, Qw = 1 }; return new PlayerState { Head = p, Left = p, Right = p, Voice = 40 }; }
        static (Net net, Game host, Game[] guests) Party(int guests) { var n = new Net(); var h = n.Add("Host"); h.Room.Host("abc 1"); n.Run(); var g = Enumerable.Range(1, guests).Select(i => n.Add("Guest" + i)).ToArray(); foreach (var q in g) { q.Room.Join("ABC1"); n.Run(.05); } n.Run(); return (n, h, g); }
        static void Raw(Game from, Channel c, byte[] d) => from.Transport.Links.Last().Send(c, d);
        static void Raw(Game from, JObject o) => Raw(from, Channel.Events, Encoding.UTF8.GetBytes(o.ToString()));

        [Test]
        public void EveryoneSeesEveryone()
        {
            var (n, h, g) = Party(3); Assert.That(h.Room.Mode, Is.EqualTo(Room.Modes.Host)); Assert.That(h.Room.Code, Is.EqualTo("ABC1")); Assert.That(h.Room.Status, Does.Contain("4 of 30")); var all = new[] { h }.Concat(g).ToArray(); for (int i = 0; i < all.Length; i++) all[i].Room.SetState(Pose(i * 10)); n.Run(.3);
            foreach (var me in all) { Assert.That(me.Room.Players.Count, Is.EqualTo(3)); foreach (var p in me.Room.Players.Values) { Assert.That(p.State.Head.X, Is.EqualTo(p.Slot * 10f)); Assert.That(p.Name, Is.EqualTo(p.Slot == 0 ? "Host" : "Guest" + p.Slot)); Assert.That(p.Place, Is.EqualTo("lobby")); Assert.That((string)p.Look["color"], Is.EqualTo("#336699")); } }
            g[0].Room.Leave(); n.Run(); Assert.That(h.Room.Players.Keys, Is.EqualTo(new[] { 2, 3 })); Assert.That(g[1].Room.Players.Keys, Is.EqualTo(new[] { 0, 3 }));
        }
        [Test]
        public void RoomHoldsThirtyPlayers()
        {
            var (n, h, g) = Party(30); Assert.That(h.Room.Players.Count, Is.EqualTo(29)); Assert.That(g[29].Room.Mode, Is.EqualTo(Room.Modes.Solo)); Assert.That(g[29].Room.Status, Does.Contain("full")); n.Run(1); Assert.That(h.Transport.Links.Count(l => l.Open), Is.EqualTo(29));
        }
        [Test]
        public void TakenCodeAndMissingHostAreExplained() { var (n, h, _) = Party(0); var x = n.Add("X"); x.Room.Host("ABC1"); n.Run(); Assert.That(x.Room.Status, Does.Contain("already has a host")); x.Room.Join("NOPE"); n.Run(); Assert.That(x.Room.Status, Does.Contain("No host is online")); Assert.That(x.Room.Busy, Is.False); x.Room.Join("!!"); Assert.That(x.Room.Status, Does.Contain("Type a room code")); }
        [Test]
        public void GuestsAreInvitedToTheHostsLevelAlsoWhenLate()
        {
            var (n, h, g) = Party(1); h.Room.Lead("maze", new JObject { ["seed"] = 77 }); h.Room.SetPlace("maze-77"); n.Run(); Assert.That(g[0].Follows, Is.EqualTo(new[] { "maze:77" })); Assert.That(g[0].Room.Players[0].Place, Is.EqualTo("maze-77")); var late = n.Add("Late"); late.Room.Join("ABC1"); n.Run(); Assert.That(late.Follows, Is.EqualTo(new[] { "maze:77" }));
        }
        [Test]
        public void LevelEventsStayInTheirPlaceAndGuestsCannotSpeakForOthers()
        {
            var (n, h, g) = Party(2); g[1].Room.SetPlace("maze-1"); n.Run(); h.Room.SendLevel(new JObject { ["k"] = "round" }); g[0].Room.SendLevel(new JObject { ["k"] = "hit" }); g[1].Room.SendLevel(new JObject { ["k"] = "far" }); n.Run();
            Assert.That(g[0].Events.Single().Item2, Is.EqualTo(0)); Assert.That(g[1].Events, Is.Empty); Assert.That(h.Events.Count, Is.EqualTo(1)); Assert.That(h.Events[0].Item2, Is.EqualTo(1)); Assert.That((string)h.Events[0].Item1["k"], Is.EqualTo("hit"));
            Raw(g[0], new JObject { ["t"] = "at", ["s"] = 2, ["at"] = "x" }); Raw(g[0], new JObject { ["t"] = "left", ["s"] = 2 }); Raw(g[0], new JObject { ["t"] = "called", ["id"] = 5, ["s"] = 0, ["door"] = true, ["level"] = "maze" }); n.Run(); Assert.That(h.Room.Players[1].Place, Is.EqualTo("x")); Assert.That(h.Room.Players[2].Place, Is.EqualTo("maze-1")); Assert.That(g[1].Room.Players.Count, Is.EqualTo(2)); Assert.That(g[1].Follows, Is.Empty);
        }
        [Test]
        public void VoiceReachesEveryoneExceptTheSpeakerAndTheMuted()
        {
            var (n, h, g) = Party(3); g[0].Room.SendVoice(new byte[] { 7, 8 }); h.Room.SendVoice(new byte[] { 9 }); n.Run(); Assert.That(g[0].Heard.Single().slot, Is.EqualTo(0)); foreach (var q in new[] { g[1], g[2] }) Assert.That(q.Heard.Select(x => x.slot), Is.EquivalentTo(new[] { 0, 1 })); Assert.That(h.Heard.Single().data, Is.EqualTo(new byte[] { 7, 8 }));
            g[1].Room.Mute(1); h.Room.Mute(1); n.Run(); foreach (var q in n.Games) q.Heard.Clear(); g[0].Room.SendVoice(new byte[] { 1 }); n.Run(); Assert.That(g[1].Heard, Is.Empty); Assert.That(h.Heard, Is.Empty); Assert.That(g[2].Heard.Count, Is.EqualTo(1));
        }
        [Test]
        public void StaffNicknamesNeedProof()
        {
            var (n, h, _) = Party(0); var x = n.Add("Zbyniu"); x.Room.Join("ABC1"); n.Run(); Assert.That(x.Room.Mode, Is.EqualTo(Room.Modes.Solo)); Assert.That(x.Room.Status, Does.Contain("reserved")); Assert.That(h.Room.Players, Is.Empty); x.Room.Host("ZZ"); n.Run(); Assert.That(x.Room.Mode, Is.EqualTo(Room.Modes.Solo));
            var y = n.Add("Ola"); y.Room.Join("ABC1"); n.Run(); Raw(y, new JObject { ["t"] = "look", ["look"] = new JObject { ["name"] = "zbyniu" } }); n.Run(); Assert.That(h.Room.Players[1].Name, Is.EqualTo("Ola")); Assert.That((string)h.Room.Players[1].Look["name"], Is.EqualTo("Ola"));
        }
        [Test]
        public void KickedPlayerDoesNotComeBack()
        {
            var (n, h, g) = Party(2); g[0].Room.Kick(2); n.Run(); Assert.That(h.Room.Players.Count, Is.EqualTo(2), "gość nie może wyrzucać"); h.Room.Kick(1); n.Run(1); Assert.That(g[0].Room.Mode, Is.EqualTo(Room.Modes.Solo)); Assert.That(g[0].Room.Migrating, Is.False); Assert.That(g[0].Room.Status, Does.Contain("removed you")); Assert.That(g[1].Room.Players.Keys, Is.EqualTo(new[] { 0 }));
            g[0].Room.Join("ABC1"); n.Run(1); Assert.That(h.Room.Players.Count, Is.EqualTo(1));
        }
        [Test]
        public void GarbageFromAGuestChangesNothing()
        {
            var (n, h, g) = Party(2); g[0].Room.SetState(Pose(5)); n.Run(); var r = new Random(4);
            byte[] State(Action<PlayerState> change) { var s = Pose(5); change(s); using (var ms = new MemoryStream()) using (var w = new BinaryWriter(ms)) { w.Write((ushort)20000); s.Write(w); return ms.ToArray(); } }
            foreach (var bad in new[] { State(s => s.Head.X = float.NaN), State(s => s.Head.Y = 1e9f), State(s => s.Left.X = 500), State(s => s.Right.Qw = 0) }) Raw(g[0], Channel.State, bad); n.Run(.05); Assert.That(h.Room.Players[1].State.Head.X, Is.EqualTo(5f)); Assert.That(h.Room.Players[1].State.Left.X, Is.EqualTo(5f));
            for (int i = 0; i < 400; i++) { var d = new byte[r.Next(0, 90)]; r.NextBytes(d); Raw(g[0], (Channel)(i % 3), d); } Raw(g[0], Channel.Events, new byte[Room.MaxEvent + 1]); Raw(g[0], Channel.Events, Encoding.UTF8.GetBytes(new string('[', 5000)));
            foreach (var bad in new[] { "{\"t\":5}", "{\"t\":\"mute\",\"s\":\"x\"}", "{\"t\":\"mute\",\"s\":99999999999999999999}", "{\"t\":\"look\",\"look\":[1]}", "{\"t\":\"lvl\",\"d\":3}", "{\"t\":\"report\",\"s\":-1}", "{\"t\":\"at\",\"at\":{}}", "[]", "null", "{" }) Raw(g[0], Channel.Events, Encoding.UTF8.GetBytes(bad));
            Assert.DoesNotThrow(() => n.Run()); Assert.That(h.Room.Players.Count, Is.EqualTo(2)); Assert.That(h.Room.Reports, Is.Empty); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Guest));
        }
        [Test]
        public void GarbageFromAHostDoesNotCrashAGuest()
        {
            var (n, h, g) = Party(1); var to = h.Transport.Links.Last(); var r = new Random(5); for (int i = 0; i < 600; i++) { var d = new byte[r.Next(0, 160)]; r.NextBytes(d); to.Send((Channel)(i % 3), d); }
            foreach (var bad in new[] { "{\"t\":\"welcome\"}", "{\"t\":\"join\",\"p\":{\"s\":77}}", "{\"t\":\"join\",\"p\":{\"s\":1}}", "{\"t\":\"left\"}", "{\"t\":\"called\"}", "{\"t\":\"reply\"}", "{\"t\":\"lvl\"}" }) to.Send(Channel.Events, Encoding.UTF8.GetBytes(bad)); Assert.DoesNotThrow(() => n.Run()); Assert.That(g[0].Room.Players.Keys, Is.EqualTo(new[] { 0 }));
        }
        [Test]
        public void FloodOfStatesIsDroppedButEventsAreNot()
        {
            var (n, h, g) = Party(2); for (int i = 0; i < 3000; i++) Raw(g[0], Channel.Voice, new byte[] { 0, 1 }); n.Run(.02); Assert.That(g[1].Heard.Count, Is.LessThan(200)); for (int i = 0; i < 500; i++) g[0].Room.SendLevel(new JObject { ["i"] = i }); n.Run(); Assert.That(h.Events.Count, Is.EqualTo(500));
        }
        [Test]
        public void RoomSurvivesTheHost()
        {
            var (n, h, g) = Party(3); h.Room.SetState(Pose(1)); foreach (var q in g) q.Room.SetState(Pose(2)); n.Run(); h.Crash(); n.Run(20); var hosts = g.Where(q => q.Room.Mode == Room.Modes.Host).ToArray(); Assert.That(hosts.Length, Is.EqualTo(1)); Assert.That(hosts[0], Is.EqualTo(g[0])); Assert.That(hosts[0].Room.Players.Count, Is.EqualTo(2)); Assert.That(hosts[0].Room.Code, Is.EqualTo("ABC1")); Assert.That(g.All(q => !q.Room.Migrating), Is.True);
            g[0].Crash(); n.Run(25); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Host)); Assert.That(g[2].Room.Mode, Is.EqualTo(Room.Modes.Guest));
        }
        [Test]
        public void MigrationGivesUpWithoutTheServer() { var (n, h, g) = Party(1); h.Crash(); n.Offline = true; n.Run(80); Assert.That(g[0].Room.Migrating, Is.True); n.Run(15); Assert.That(g[0].Room.Migrating, Is.False); Assert.That(g[0].Room.Mode, Is.EqualTo(Room.Modes.Solo)); Assert.That(g[0].Room.Status, Does.Contain("Playing solo")); }
        [Test]
        public void SleepingHostIsReplacedAndComesBackAsGuest()
        {
            var (n, h, g) = Party(2); foreach (var q in new[] { h, g[0], g[1] }) q.Room.SetState(Pose(1)); n.Run(1); h.Dead = true; n.Run(8); Assert.That(g[0].Room.Mode, Is.EqualTo(Room.Modes.Guest), "krótka przerwa niczego nie zmienia"); n.Hosts.Remove(Room.Prefix + "ABC1"); n.Run(12); Assert.That(g.Count(q => q.Room.Mode == Room.Modes.Host), Is.EqualTo(1));
            h.Dead = false; h.Transport.WakeUp(); n.Run(3); Assert.That(h.Room.Mode, Is.EqualTo(Room.Modes.Guest)); Assert.That(h.Room.Players.Count, Is.EqualTo(2));
        }
        [Test]
        public void SilentGuestIsRemoved() { var (n, h, g) = Party(2); foreach (var q in new[] { h, g[0], g[1] }) q.Room.SetState(Pose(1)); n.Run(1); g[0].Dead = true; n.Run(29); Assert.That(h.Room.Players.Count, Is.EqualTo(2)); n.Run(3); Assert.That(h.Room.Players.Keys, Is.EqualTo(new[] { 2 })); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Guest)); }
        [Test]
        public void HostSaysGoodbye() { var (n, h, g) = Party(2); h.Room.SetState(Pose(1)); n.Run(1); h.Room.Leave(); n.Run(.1); Assert.That(g.All(q => q.Room.Migrating), Is.True); n.Run(2); Assert.That(g[0].Room.Mode, Is.EqualTo(Room.Modes.Host)); n.Run(5); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Guest)); }
        [Test]
        public void ReportsReachTheHost() { var (n, h, g) = Party(2); g[0].Room.SendReport(2, "Rude language that is far too long to keep"); n.Run(); Assert.That(h.Room.Reports.Single().Target, Is.EqualTo("Guest2")); Assert.That(h.Room.Reports[0].Reason.Length, Is.EqualTo(24)); Assert.That(h.Room.Reports[0].From, Is.EqualTo("Guest1")); }
        [Test]
        public void FullPacketFitsInOneDatagram() => Assert.That(3 + Room.MaxPacket * (PlayerState.Size + 1), Is.LessThan(1200));
        [Test]
        public void ProfileKeepsOnlySimpleValues()
        {
            var p = PlayerState.CleanProfile(JObject.Parse("{\"name\":\"" + new string('x', 200) + "\",\"n\":3,\"big\":1e30,\"o\":{\"a\":1},\"l\":[\"a\",5,\"b\"],\"bad key\":1,\"ok\":true,\"z\":null,\"huge\":123456789012345678901234567890}")); Assert.That(((string)p["name"]).Length, Is.EqualTo(64)); Assert.That(p.Properties().Select(q => q.Name), Is.EquivalentTo(new[] { "name", "n", "l", "ok", "z" })); Assert.That(p["l"].Count(), Is.EqualTo(2));
        }
    }
}
