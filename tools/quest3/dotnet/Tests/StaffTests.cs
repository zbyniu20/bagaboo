using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using BagaBoo.Core.Net;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    /// <summary>Jedyny admin BoyIsGamer, kary, Staff room i pełny pokój. Klucze są jednorazowe, powstały tylko dla testów.</summary>
    public partial class RoomTests
    {
        const long T0 = 1900000000;
        static byte[] Secret(byte seed) => Enumerable.Range(1, 32).Select(i => (byte)(i * 7 + seed)).ToArray();
        static readonly byte[] AdminKey = Secret(1), ServerKey = Secret(2), WrongKey = Secret(3);
        static readonly Proof.Keys TestKeys = new Proof.Keys { Staff = { ["boyisgamer"] = Proof.PublicOf(AdminKey) }, Server = Proof.PublicOf(ServerKey) };
        sealed class Signed : IIdentity
        {
            readonly byte[] key; readonly string type; public string Nick { get; } public string Forged; public Signed(string nick, byte[] key, string type) { Nick = nick; this.key = key; this.type = type; }
            public void Prove(string aud, string nonce, Action<string> done) => done(Forged ?? Proof.Sign(key, type, Nick, aud, nonce, T0));
        }
        static Signed Boss() => new Signed("BoyIsGamer", AdminKey, "LOCAL"); static Signed Account(string nick) => new Signed(nick, ServerKey, "JWT");
        static (Net net, Game host, Game[] guests) Club(IIdentity host, params (string name, IIdentity id)[] guests)
        {
            var n = new Net(); Game Make(string name, IIdentity id) { var g = n.Add(name); g.Room.Keys = TestKeys; g.Room.Clock = () => T0 + (long)n.Time; g.Room.Identity = id; return g; }
            var h = Make(host?.Nick ?? "Host", host); h.Room.Host("ABC1"); n.Run(); var all = guests.Select(q => Make(q.name, q.id)).ToArray(); foreach (var g in all) { g.Room.Join("ABC1"); n.Run(.1); } n.Run(); return (n, h, all);
        }
        static JObject Mod(string action, int slot, JToken extra = null) => new JObject { ["t"] = "mod", ["a"] = action, ["s"] = slot, ["x"] = extra };

        // ---------- dowody ----------
        [Test]
        public void KeyExportedByTheWebGameWorksHere()
        {
            var g = (JObject)GoldenFile.Load("staffkey.json"); string text = (string)g["exported"], aud = (string)g["audience"], nonce = (string)g["nonce"]; var pub = JObject.Parse(text)["pub"]; var keys = new Proof.Keys { Staff = { ["boyisgamer"] = ((string)pub["x"], (string)pub["y"]) }, Server = Proof.PublicOf(ServerKey) };
            Assert.That(Proof.Verify((string)g["webProof"], aud, nonce, T0, keys), Is.EqualTo("BoyIsGamer")); var k = StaffKey.Import(text, keys); Assert.That(k, Is.Not.Null); Assert.That(k.Sign(aud, nonce, T0), Is.Null); Assert.That(k.Unlock("111111"), Is.False); Assert.That(k.Unlock("48"), Is.False); Assert.That(k.Unlock((string)g["pin"]), Is.True);
            string mine = k.Sign(aud, nonce, 3980000000); TestContext.WriteLine("DOWOD " + mine); Assert.That(Proof.Verify(mine, aud, nonce, T0, keys), Is.EqualTo("BoyIsGamer")); Assert.That(mine, Is.EqualTo((string)g["csharpProof"]), "oryginalny kod sprawdza dokładnie ten podpis (golden/staffkey.mjs --check)");
            Assert.That(StaffKey.Import(k.Text, keys).Unlock((string)g["pin"]), Is.True); Assert.That(StaffKey.Import(text, Proof.Real), Is.Null, "klucz spoza listy ekipy"); Assert.That(StaffKey.Import("{}", keys), Is.Null); Assert.That(StaffKey.Import("nie json", keys), Is.Null); Assert.That(StaffKey.Import(null, keys), Is.Null);
        }
        [Test]
        public void ProofIsForOneRoomOneNonceAndTwoMinutes()
        {
            string p = Proof.Sign(AdminKey, "LOCAL", "BoyIsGamer", "room", "n1", T0); Assert.That(Proof.Verify(p, "room", "n1", T0 + 119, TestKeys), Is.EqualTo("BoyIsGamer")); Assert.That(Proof.Verify(p, "room", "n1", T0 + 121, TestKeys), Is.Null); Assert.That(Proof.Verify(p, "other", "n1", T0, TestKeys), Is.Null); Assert.That(Proof.Verify(p, "room", "n2", T0, TestKeys), Is.Null); Assert.That(Proof.Verify(p, "room", "", T0, TestKeys), Is.Null);
            Assert.That(Proof.Verify(Proof.Sign(WrongKey, "LOCAL", "BoyIsGamer", "room", "n1", T0), "room", "n1", T0, TestKeys), Is.Null); Assert.That(Proof.Verify(Proof.Sign(AdminKey, "LOCAL", "spikyvr", "room", "n1", T0), "room", "n1", T0, TestKeys), Is.Null, "tylko BoyIsGamer ma klucz ekipy"); Assert.That(Proof.Verify(Proof.Sign(AdminKey, "JWT", "BoyIsGamer", "room", "n1", T0), "room", "n1", T0, TestKeys), Is.Null, "klucz ekipy nie udaje serwera"); Assert.That(Proof.Verify(Proof.Sign(ServerKey, "JWT", "BoyIsGamer", "room", "n1", T0), "room", "n1", T0, TestKeys), Is.EqualTo("BoyIsGamer"));
            var parts = p.Split('.'); foreach (string bad in new[] { null, "", "a.b", "a.b.c", parts[0] + "." + parts[1] + ".", parts[0] + "." + parts[1] + "." + Proof.B64(new byte[64]), parts[0] + "." + Proof.B64(Encoding.UTF8.GetBytes("[1]")) + "." + parts[2], "%%." + parts[1] + "." + parts[2] }) Assert.That(Proof.Verify(bad, "room", "n1", T0, TestKeys), Is.Null, bad);
        }
        [Test]
        public void RealKeysAreTheOnesFromTheWebGame()
        {
            string root = System.IO.Path.GetFullPath(System.IO.Path.Combine(GoldenFile.Project, "../..")), config = System.IO.File.ReadAllText(root + "/core/config.js"), auth = System.IO.File.ReadAllText(root + "/core/auth.js"); var (x, y) = Proof.Real.Staff["boyisgamer"]; Assert.That(config, Does.Contain(x)); Assert.That(config, Does.Contain(y)); Assert.That(auth, Does.Contain(Proof.Real.Server.x)); Assert.That(auth, Does.Contain(Proof.Real.Server.y)); Assert.That(Proof.Real.Staff.Count, Is.EqualTo(1), "jeden admin");
        }

        // ---------- rangi ----------
        [Test]
        public void OnlyTheProvenNicknameMakesAnAdmin()
        {
            var forged = new Signed("BoyIsGamer", WrongKey, "LOCAL"); var (n, h, g) = Club(null, ("x", Boss()), ("BoyIsGamer", null), ("y", forged), ("spikyvr", Account("spikyvr"))); Assert.That(h.Room.Players.Values.Select(p => (p.Name, p.Rank)), Is.EqualTo(new[] { ("BoyIsGamer", Rank.Admin), ("spikyvr", Rank.Player) })); Assert.That(g[0].Room.MyRank, Is.EqualTo(Rank.Admin)); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Solo)); Assert.That(g[2].Room.Status, Does.Contain("reserved")); Assert.That(g[3].Room.Players[1].Rank, Is.EqualTo(Rank.Admin));
            Raw(g[3], Mod("ban", 1)); Raw(g[3], new JObject { ["t"] = "look", ["look"] = new JObject { ["name"] = "BoyIsGamer", ["r"] = 2 } }); n.Run(); Assert.That(h.Room.Players.Count, Is.EqualTo(2)); Assert.That(h.Room.Players[2].Name, Is.EqualTo("spikyvr")); Assert.That(h.Room.Book.Bans, Is.Empty);
        }
        [Test]
        public void GuestsLeaveAHostWhoOnlyPretendsToBeStaff()
        {
            var fake = Boss(); fake.Forged = "a.b.c"; var (n, h, g) = Club(fake, ("Ola", null)); Assert.That(g[0].Room.Mode, Is.EqualTo(Room.Modes.Guest)); Assert.That(g[0].Room.Players[0].Rank, Is.EqualTo(Rank.Player)); n.Run(Room.ProofWait + 1); Assert.That(g[0].Room.Mode, Is.EqualTo(Room.Modes.Solo)); Assert.That(g[0].Room.Status, Does.Contain("could not prove"));
            var (n2, h2, g2) = Club(Boss(), ("Ola", null)); n2.Run(Room.ProofWait + 1); Assert.That(g2[0].Room.Mode, Is.EqualTo(Room.Modes.Guest)); Assert.That(g2[0].Room.Players[0].Rank, Is.EqualTo(Rank.Admin)); Assert.That(h2.Room.MyRank, Is.EqualTo(Rank.Admin));
        }
        [Test]
        public void AdminGuestKicksBansAndUnbans()
        {
            var (n, h, g) = Club(null, ("x", Boss()), ("Ola", null), ("Jan", null)); g[0].Room.Act("kick", 2); n.Run(); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Solo)); Assert.That(g[1].Room.Status, Does.Contain("kicked")); g[1].Room.Join("ABC1"); n.Run(); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Guest), "po kicku można wrócić");
            g[0].Room.Act("ban", h.Room.Players.Values.First(p => p.Name == "Ola").Slot); n.Run(); Assert.That(g[1].Room.Status, Does.Contain("banned")); g[1].Room.Join("ABC1"); n.Run(); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Solo)); Assert.That(g[0].Room.Bans.Keys, Is.EqualTo(new[] { "ola" })); g[0].Room.Act("unban", -1, "ola"); n.Run(); Assert.That(g[0].Room.Bans, Is.Empty); g[1].Room.Join("ABC1"); n.Run(); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Guest));
            Raw(g[2], Mod("kick", 1)); n.Run(); Assert.That(g[0].Room.Mode, Is.EqualTo(Room.Modes.Guest));
        }
        [Test]
        public void BanEndsAfterOneDay() { var b = new HostBook(); b.Ban(" Ola ", 100); Assert.That(b.BannedUntil("OLA", 99), Is.EqualTo(100)); var again = HostBook.Read(b.Write()); Assert.That(again.BannedUntil("ola", 99), Is.EqualTo(100)); Assert.That(again.BannedUntil("ola", 100), Is.EqualTo(0)); Assert.That(again.Bans, Is.Empty); Assert.That(HostBook.Read(null).Bans, Is.Empty); }
        [Test]
        public void NobodyElseCanEverGetPowers()
        {
            var (n, h, g) = Club(Account("Jan"), ("x", Boss()), ("q", Account("spikyvr")), ("w", Account("lincolnvr"))); Assert.That(h.Room.MyRank, Is.EqualTo(Rank.Player), "gospodarz bez rangi"); foreach (var q in g.Skip(1)) { Assert.That(q.Room.MyRank, Is.EqualTo(Rank.Player)); foreach (string a in new[] { "kick", "ban", "gooby", "invite" }) Raw(q, Mod(a, 1, "staff")); } Raw(g[0], Mod("mod", 2, true)); n.Run(); Assert.That(h.Room.Players.Count, Is.EqualTo(3)); Assert.That(h.Room.Players.Values.Count(p => p.Rank == Rank.Admin), Is.EqualTo(1)); Assert.That(g[0].Scares, Is.EqualTo(0)); Assert.That(g[0].Invites, Is.Empty);
            h.Room.Act("invite", 2, "staff"); n.Run(); Assert.That(g[1].Invites, Is.Empty); Assert.That(Enum.GetNames(typeof(Rank)), Is.EqualTo(new[] { "Player", "Admin" }));
        }

        // ---------- Staff room ----------
        [Test]
        public void StaffRoomIsForStaffAndInvitedPlayers()
        {
            var (n, h, g) = Club(null, ("x", Boss()), ("Ola", null), ("Jan", null)); g[0].Room.SetPlace("staff"); n.Run(); Assert.That(g[0].Room.Mode, Is.EqualTo(Room.Modes.Guest)); Assert.That(g[1].Room.MayEnterStaff, Is.False); g[0].Room.Act("invite", 2, "staff"); n.Run(); Assert.That(g[1].Invites, Is.EqualTo(new[] { "staff" })); Assert.That(g[1].Room.MayEnterStaff, Is.True); g[1].Room.SetPlace("maze"); g[1].Room.SetPlace("staff"); n.Run(1); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Guest));
            g[2].Room.SetPlace("staff"); n.Run(); Assert.That(g[2].Room.Status, Does.Contain("broke into")); Assert.That(h.Room.Book.BannedUntil("jan", T0 + 6 * HostBook.Day), Is.GreaterThan(0)); g[0].Room.Act("invite", 2, "lobby"); n.Run(); Assert.That(g[1].Room.MayEnterStaff, Is.False); n.Run(5); Assert.That(g[1].Room.Mode, Is.EqualTo(Room.Modes.Guest)); n.Run(Room.SendOutWait); Assert.That(g[1].Room.Status, Does.Contain("kicked"), "odesłany nie wyszedł"); Assert.That(h.Room.Book.BannedUntil("ola", T0), Is.EqualTo(0));
            g[0].Room.Act("invite", 0, "staff"); n.Run(); Assert.That(h.Invites, Is.EqualTo(new[] { "staff" })); Assert.That(h.Room.MayEnterStaff, Is.True, "admin zaprasza też gospodarza");
        }
        [Test]
        public void InvitedPlayerIsNotPunishedByANewHost() { var (n, h, g) = Club(null, ("Ola", null)); g[0].Room.Leave(); g[0].Room.SetPlace("staff"); g[0].Room.Join("ABC1"); n.Run(); Assert.That(g[0].Room.Mode, Is.EqualTo(Room.Modes.Guest)); Assert.That(g[0].Invites, Is.EqualTo(new[] { "lobby" })); Assert.That(h.Room.Players[1].Place, Is.EqualTo("")); Assert.That(h.Room.Book.Bans, Is.Empty); }

        // ---------- dodatki ----------
        [Test]
        public void HammersAndSizeWorkOnlyForStaff()
        {
            var (n, h, g) = Club(null, ("x", Boss()), ("Ola", null)); foreach (var q in g) { var s = Pose(3); s.Tool = Tool.Ban; s.Scale = 4; q.Room.SetState(s); } h.Room.SetState(Pose(0)); n.Run(.4); var seen = g[1].Room.Players[1].State; Assert.That(seen.Tool, Is.EqualTo(Tool.Ban)); Assert.That(seen.Scale, Is.EqualTo(4).Within(.05)); seen = g[0].Room.Players[2].State; Assert.That(seen.Tool, Is.EqualTo(Tool.None)); Assert.That(seen.Scale, Is.EqualTo(1));
        }
        [Test]
        public void GoobyOnlyFromStaffAndNotTooOften()
        {
            var (n, h, g) = Club(null, ("x", Boss()), ("Ola", null)); g[0].Room.Act("gooby", 2); g[0].Room.Act("gooby", 2); g[0].Room.Act("gooby", 0); Raw(g[1], Mod("gooby", 1)); n.Run(); Assert.That(g[1].Scares, Is.EqualTo(1)); Assert.That(h.Scares, Is.EqualTo(1)); Assert.That(g[0].Scares, Is.EqualTo(0)); n.Run(4); g[0].Room.Act("gooby", 2); n.Run(); Assert.That(g[1].Scares, Is.EqualTo(2));
        }
        [Test]
        public void InvisibleAdminIsHiddenByTheHost()
        {
            var (n, h, g) = Club(null, ("x", Boss()), ("Ola", null)); h.Room.SetState(Pose(0)); Assert.That(g[1].Room.Players[1].Place, Is.EqualTo("lobby")); g[0].Room.Hide(true); n.Run(); Assert.That(g[1].Room.Players[1].Place, Is.EqualTo("?")); g[0].Room.SetState(Pose(55)); g[0].Room.SetPlace("maze"); g[0].Room.SetPlace("lobby"); n.Run(.4); Assert.That(g[1].Room.Players[1].State?.Head.X, Is.Not.EqualTo(55)); Assert.That(g[1].Room.Players[1].Place, Is.EqualTo("?")); g[0].Room.Hide(false); n.Run(.4); Assert.That(g[1].Room.Players[1].Place, Is.EqualTo("lobby")); Assert.That(g[1].Room.Players[1].State.Head.X, Is.EqualTo(55));
            Raw(g[1], new JObject { ["t"] = "hide", ["on"] = true }); n.Run(); Assert.That(g[0].Room.Players[2].Place, Is.EqualTo("lobby"), "zwykły gracz się nie ukryje");
        }

        // ---------- pełny pokój ----------
        [Test]
        public void ThirtyPlayersSeeEachOtherWithinTheHostsUpload()
        {
            var (n, h, g) = Party(29); var all = new[] { h }.Concat(g).ToArray(); for (int i = 0; i < 30; i++) all[i].Room.SetState(Pose(i * 1.5f)); n.Run(1); foreach (var me in all) { Assert.That(me.Room.Players.Count, Is.EqualTo(29)); foreach (var p in me.Room.Players.Values) Assert.That(p.State?.Head.X, Is.EqualTo(p.Slot * 1.5f), "gracz " + p.Slot); }
            foreach (var l in h.Transport.Links) { l.Bytes = 0; l.Largest = 0; } n.Run(2); double rate = h.Transport.Links.Sum(l => l.Bytes) / 2.0; TestContext.WriteLine($"30 graczy, gospodarz wysyła {rate / 1000:0} kB/s poz, największy pakiet {h.Transport.Links.Max(l => l.Largest)} B"); Assert.That(rate, Is.LessThan(Room.HostUpload * 1.15)); Assert.That(h.Transport.Links.Max(l => l.Largest), Is.LessThan(1200));
            for (int i = 0; i < 30; i++) all[i].Room.SetState(Pose(i * 1.5f + 1)); n.Run(.5); foreach (var me in all) foreach (var p in me.Room.Players.Values) Assert.That(p.State.Head.X, Is.EqualTo(p.Slot * 1.5f + 1), "nikt nie zostaje w tyle ponad pół sekundy");
        }
        [Test]
        public void EveryoneCanSpeakAndACrowdIsHeardFromNearby()
        {
            var (n, h, g) = Party(29); var all = new[] { h }.Concat(g).ToArray(); for (int i = 0; i < 30; i++) all[i].Room.SetState(Pose(i * 2)); n.Run(.5); for (int i = 0; i < 30; i++) { foreach (var q in all) q.Heard.Clear(); all[i].Room.SendVoice(new[] { (byte)i }); n.Run(.1); Assert.That(all.Count(q => q.Heard.Count == 1), Is.EqualTo(29), "mówi " + i); n.Run(.6); }
            foreach (var q in all) q.Heard.Clear(); for (int k = 0; k < 3; k++) { foreach (var q in all) q.Room.SendVoice(new byte[] { 1 }); n.Run(.05); } foreach (var q in all) q.Heard.Clear(); foreach (var q in all) q.Room.SendVoice(new byte[] { 1 }); n.Run(.05); Assert.That(g[14].Heard.Select(x => x.slot).OrderBy(x => x), Is.EqualTo(new[] { 12, 13, 14, 16, 17, 18 }), "gracz 15 słyszy sześciu najbliższych"); Assert.That(all.Max(q => q.Heard.Count), Is.EqualTo(Room.MaxVoices));
        }
        [Test]
        public void PoseSurvivesTheTrip()
        {
            var r = new Random(5); for (int k = 0; k < 500; k++)
            {
                NetPose P(float x, float y, float z) { double a = r.NextDouble() - .5, b = r.NextDouble() - .5, c = r.NextDouble() - .5, d = r.NextDouble() - .5, l = Math.Sqrt(a * a + b * b + c * c + d * d); return new NetPose { X = x, Y = y, Z = z, Qx = (float)(a / l), Qy = (float)(b / l), Qz = (float)(c / l), Qw = (float)(d / l) }; }
                var s = new PlayerState { Head = P(-120.5f, 1.4f, 77.7f), Left = P(-121, 1, 77), Right = P(-120, 1.1f, 77.2f), Scale = .25f + k * .015f, Tool = (Tool)(k % 4), Voice = 9 }; var ms = new System.IO.MemoryStream(); s.Write(new System.IO.BinaryWriter(ms)); Assert.That(ms.Length, Is.EqualTo(PlayerState.Size)); ms.Position = 0; var o = PlayerState.Read(new System.IO.BinaryReader(ms)); Assert.That(o, Is.Not.Null);
                foreach (var (a, b) in new[] { (s.Head, o.Head), (s.Left, o.Left), (s.Right, o.Right) }) { Assert.That(Math.Abs(a.X - b.X) + Math.Abs(a.Y - b.Y) + Math.Abs(a.Z - b.Z), Is.LessThan(.002)); double dot = Math.Abs(a.Qx * b.Qx + a.Qy * b.Qy + a.Qz * b.Qz + a.Qw * b.Qw); Assert.That(2 * Math.Acos(Math.Min(1, dot)) * 180 / Math.PI, Is.LessThan(.35)); }
                Assert.That(o.Tool, Is.EqualTo(s.Tool)); Assert.That(o.Scale / Math.Min(8, s.Scale), Is.EqualTo(1).Within(.012));
            }
        }
    }
}
