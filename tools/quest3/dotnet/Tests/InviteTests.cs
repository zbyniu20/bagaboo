using System.Linq;
using BagaBoo.Core.Net;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    /// <summary>Zaproszenia do wspólnej gry: 10 s na odpowiedź, najwyżej 3 próby bez zgody.</summary>
    public partial class RoomTests
    {
        static JObject Seed(long s) => new JObject { ["seed"] = s };
        static (Net n, Game h, Game[] g) Awake(int guests) { var a = Party(guests); foreach (var q in a.guests.Append(a.host)) q.Room.SetState(Pose(1)); return a; }
        [Test]
        public void AcceptedInviteBringsTheSameLayoutAndResetsTheLimit()
        {
            var (n, h, g) = Party(2); g[0].Room.Call(2, "maze", Seed(77)); n.Run(); var i = g[1].Calls.Single(); Assert.That((i.From, i.Level, (long)i.Data["seed"], i.Door), Is.EqualTo(("Guest1", "maze", 77L, false))); Assert.That(g[0].Room.Waiting(2), Is.True); Assert.That(h.Calls, Is.Empty);
            g[1].Room.Answer(i, false); n.Run(); Assert.That(g[0].Room.InvitesLeft(2), Is.EqualTo(2)); Assert.That(g[0].Toasts.Last(), Does.Contain("declined").And.Contain("2")); g[0].Room.Call(2, "maze", Seed(77)); n.Run(); g[1].Room.Answer(g[1].Calls.Last(), true); n.Run(); Assert.That(g[0].Toasts.Last(), Does.Contain("accepted")); Assert.That(g[0].Room.InvitesLeft(2), Is.EqualTo(3)); Assert.That(g[0].Room.Waiting(2), Is.False);
        }
        [Test]
        public void SilenceIsARefusalAndTheFourthInviteIsBlocked()
        {
            var (n, h, g) = Awake(2); for (int k = 1; k <= 3; k++) { g[0].Room.Call(2, "maze", Seed(5)); n.Run(1); g[0].Room.Call(2, "maze", Seed(5)); n.Run(8); Assert.That(g[1].Calls.Count, Is.EqualTo(k), "jedno pytanie naraz"); Assert.That(g[0].Room.InvitesLeft(2), Is.EqualTo(4 - k)); n.Run(5); Assert.That(g[0].Toasts.Last(), Does.Contain("did not answer")); Assert.That(g[0].Room.InvitesLeft(2), Is.EqualTo(3 - k)); }
            Raw(g[0], new JObject { ["t"] = "call", ["s"] = 2, ["level"] = "maze" }); n.Run(); Assert.That(g[1].Calls.Count, Is.EqualTo(3), "zmieniona gra gościa nie obejdzie limitu"); Assert.That(g[0].Toasts.Last(), Does.Contain("already invited"));
            g[1].Room.Call(1, "maze", Seed(5)); h.Room.Call(2, "maze", Seed(5)); n.Run(); Assert.That(g[0].Calls.Count, Is.EqualTo(1), "limit dotyczy pary"); Assert.That(g[1].Calls.Count, Is.EqualTo(4));
        }
        [Test]
        public void ComingBackToTheRoomDoesNotResetTheLimit()
        {
            var (n, h, g) = Party(2); for (int k = 0; k < 3; k++) { g[0].Room.Call(2, "maze", Seed(5)); n.Run(); g[1].Room.Answer(g[1].Calls.Last(), false); n.Run(); } g[0].Room.Leave(); n.Run(); g[0].Room.Join("ABC1"); n.Run(); g[0].Room.Call(2, "maze", Seed(5)); n.Run(); Assert.That(g[1].Calls.Count, Is.EqualTo(3)); Assert.That(g[0].Room.InvitesLeft(2), Is.EqualTo(0));
        }
        [Test]
        public void HostIsInvitedTooAndBusyPlayersAreNotCounted()
        {
            var (n, h, g) = Party(2); g[0].Room.Call(0, "maze", Seed(9)); n.Run(); Assert.That(h.Calls.Single().From, Is.EqualTo("Guest1")); g[1].Room.Call(0, "arena", null); n.Run(); Assert.That(h.Calls.Count, Is.EqualTo(1)); Assert.That(g[1].Toasts.Last(), Does.Contain("another invite")); Assert.That(g[1].Room.InvitesLeft(0), Is.EqualTo(3)); Assert.That(g[1].Room.Waiting(0), Is.False);
            h.Room.Answer(h.Calls[0], null); n.Run(); Assert.That(g[0].Room.InvitesLeft(0), Is.EqualTo(3), "już tam jest: próba się nie liczy");
        }
        [Test]
        public void MutedPlayersCannotNagAndTheStaffRoomIsNotForInvites()
        {
            var (n, h, g) = Party(2); g[1].Room.Mute(1); n.Run(); g[0].Room.Call(2, "maze", Seed(5)); n.Run(); Assert.That(g[1].Calls, Is.Empty); g[0].Room.Call(0, "staff", null); n.Run(); Assert.That(h.Calls, Is.Empty);
        }
        [Test]
        public void DoorsOfTheHostStopAskingAfterThreeRefusals()
        {
            var (n, h, g) = Awake(1); h.Room.Lead("maze", Seed(1)); n.Run(); h.Room.Lead("arena", Seed(2)); n.Run(); Assert.That(g[0].Follows, Is.EqualTo(new[] { "maze:1", "arena:2" })); g[0].Room.Answer(g[0].Calls[0], true); n.Run(); g[0].Room.Answer(g[0].Calls[1], false); n.Run();
            for (int k = 0; k < 4; k++) { h.Room.Lead("maze", Seed(3 + k)); n.Run(13); } Assert.That(g[0].Calls.Count, Is.EqualTo(4)); h.Room.Call(1, "maze", Seed(9)); n.Run(); Assert.That(g[0].Calls.Count, Is.EqualTo(5), "osobiście nadal wolno");
        }
        [Test]
        public void GuestsPlayTogetherWithoutTheHost()
        {
            var (n, h, g) = Party(3); foreach (var q in g.Skip(1)) q.Room.SetPlace("lasttile"); n.Run(); Assert.That(g[1].Room.Leader, Is.EqualTo(2)); Assert.That(g[2].Room.Leader, Is.EqualTo(2)); Assert.That(g[0].Room.Leader, Is.EqualTo(0));
            g[1].Room.SendLevel(new JObject { ["k"] = "st" }); g[2].Room.SendLevel(new JObject { ["k"] = "out" }); n.Run(); Assert.That(g[2].Events.Single().Item2, Is.EqualTo(2)); Assert.That(g[1].Events.Single().Item2, Is.EqualTo(3)); Assert.That(h.Events.Concat(g[0].Events), Is.Empty);
            h.Room.SetPlace("lasttile"); n.Run(); Assert.That(g[1].Room.Leader, Is.EqualTo(0)); g[1].Room.SendLevel(new JObject { ["k"] = "x" }); n.Run(); Assert.That(h.Events.Single().Item2, Is.EqualTo(2)); Assert.That(g[2].Events.Count, Is.EqualTo(1));
        }
    }
}
