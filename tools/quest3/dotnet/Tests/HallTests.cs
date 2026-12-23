using System;
using System.IO;
using System.Linq;
using BagaBoo.Core.Rules;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    /// <summary>Terminale sal Levels i Games: listy, trudność, Daily Run, mutatory, sezon.</summary>
    public class HallTests
    {
        static readonly JObject G = (JObject)GoldenFile.Load("rules.json"); static readonly GameData Data = new GameData(File.ReadAllText(Path.Combine(GoldenFile.Project, "game-data.json"))); static readonly DateTime Noon = new DateTime(2026, 12, 23, 12, 0, 0, DateTimeKind.Utc);

        [Test]
        public void EveryDoorOnTheTerminalLeadsSomewhere()
        {
            var h = new Halls(Data); Assert.That(h.Levels.Count(l => !l.Secret), Is.EqualTo(18)); Assert.That(h.Modes.Count, Is.EqualTo(11));
            foreach (var e in h.Levels.Concat(h.Modes).Where(e => !e.Secret)) { Assert.That(Data.Levels.Any(l => l.Id == e.Target), e.Target); Assert.That(Data.Raw["cards"][e.Target], Is.Not.Null, e.Target); Assert.That(File.Exists(Path.Combine(GoldenFile.Project, "levels", e.Target + ".json")), e.Target); }
            foreach (var m in h.Modes) Assert.That(h.Wings.Any(w => w.Id == m.Wing), m.Target); foreach (var l in h.Levels.Where(l => !l.Secret)) Assert.That(l.Threat, Is.InRange(1, 5));
        }
        [Test] public void DailySeedIsIdentical() { foreach (var c in G["daily"]) Assert.That(Daily.Seed((string)c["id"], (string)c["day"]), Is.EqualTo((uint)c["seed"])); }
        [Test]
        public void KrampusComesOnlyBeforeChristmas()
        {
            var h = new Halls(Data); bool Shown(int m, int d) => h.Open(new DateTime(2026, m, d, 12, 0, 0, DateTimeKind.Utc)).Any(l => l.Target == "krampus"); Assert.That(Shown(12, 1) && Shown(12, 23)); Assert.That(Shown(12, 24) || Shown(11, 30) || Shown(6, 1), Is.False);
        }
        [Test]
        public void DailyRunHasItsOwnTimesAndOneBonusADay()
        {
            var s = new JObject(); string date = Daily.Date(Noon); Daily.Set(s, "maze", true); Assert.That(Daily.On(s, "maze") && !Daily.On(s, "well")); Daily.Set(s, "hospital", true); Assert.That(Daily.On(s, "hospital"), Is.False); Assert.That(Daily.Is("maze", Daily.Seed("maze", date), date) && !Daily.Is("maze", 5, date));
            Assert.That(LevelReward.Record(s, "maze", 100, date)); Assert.That(LevelReward.Record(s, "maze", 120, date), Is.False); Assert.That(LevelReward.Record(s, "maze", 90, date)); Assert.That(LevelReward.Top(s, "maze", date), Is.EqualTo(new[] { 90.0, 100, 120 })); Assert.That(LevelReward.Top(s, "maze"), Is.Empty);
            var a = LevelReward.Give(s, "maze", 1000, 100, "d", 1, date); var b = LevelReward.Give(s, "maze", 1000, 100, "d", 1, date); Assert.That(a.DailyBonus, Is.EqualTo(300)); Assert.That(b.DailyBonus, Is.Zero); Assert.That((int)s["dailyRuns"], Is.EqualTo(1)); Assert.That((double)s["wallet"], Is.EqualTo(1400));
            LevelReward.Record(s, "maze", 80, "2026-12-24"); Assert.That(((JObject)s["dailyTop"]).Count, Is.EqualTo(1), "stare dni znikają z zapisu");
        }
        [Test]
        public void DifficultyIsRememberedPerLevel()
        {
            var s = new JObject(); Difficulty.Set(s, "furas", "nightmare"); Assert.That(Difficulty.For(s, "furas"), Is.SameAs(Difficulty.Nightmare)); Assert.That(Difficulty.For(s, "maze"), Is.SameAs(Difficulty.Normal)); Difficulty.Set(s, "furas", "śmieci"); Assert.That(Difficulty.For(s, "furas"), Is.SameAs(Difficulty.Normal));
            Difficulty.Set(s, "furas", "nightmare"); LevelReward.Record(s, "furas", 50); Assert.That(LevelReward.Top(s, "furas"), Is.EqualTo(new[] { 50.0 })); Difficulty.Set(s, "furas", "normal"); Assert.That(LevelReward.Top(s, "furas"), Is.Empty);
        }
        [Test]
        public void MutatorGivesNoRewardsAndIsNotSaved()
        {
            var h = new Halls(Data); Assert.That(h.CanMutate("maze"), Is.False); h.CycleMutator("maze"); Assert.That(h.Mutator("maze"), Is.EqualTo("off")); h.CycleMutator("furas"); Assert.That(h.Mutator("furas"), Is.EqualTo("dark")); Assert.That(new Visit("furas", false, h.Mutator("furas"), () => .5).GivesRewards, Is.False); h.CycleMutator("furas"); h.CycleMutator("furas"); Assert.That(h.Mutator("furas"), Is.EqualTo("off")); Assert.That(new Visit("furas", false, "off", () => .5).GivesRewards);
        }
    }
}
