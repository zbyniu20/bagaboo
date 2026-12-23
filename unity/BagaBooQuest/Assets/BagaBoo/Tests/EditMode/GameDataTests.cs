using System.IO;
using System.Linq;
using System.Runtime.CompilerServices;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    public class GameDataTests
    {
        static string Json([CallerFilePath] string here = "") => File.ReadAllText(Path.Combine(Path.GetDirectoryName(here), "..", "..", "Resources", "game-data.json"));

        [Test]
        public void RegistryIsComplete()
        {
            var d = new GameData(Json());
            Assert.That(d.Playable.Count(l => l.Kind == "hub"), Is.EqualTo(6)); Assert.That(d.Playable.Count(l => l.Kind == "level"), Is.EqualTo(21)); Assert.That(d.Playable.Count(l => l.Kind == "game"), Is.EqualTo(11));
            Assert.That(d.Playable.Count(l => l.Hidden), Is.EqualTo(3)); Assert.That(d.Levels.Select(l => l.Id), Is.Unique); Assert.That(d.Levels.Single(l => l.Kind == "virtual").Id, Is.EqualTo("route"));
            foreach (var l in d.Playable.Where(l => l.Kind != "hub")) { Assert.That(d.Raw["cards"][l.Id], Is.Not.Null, "karta " + l.Id); Assert.That(d.Raw["light"][l.Light], Is.Not.Null, "światło " + l.Light); }
        }

        [Test]
        public void ImportRulesProtectStaffItems()
        {
            var r = new GameData(Json()).ImportRules();
            Assert.That(r.StaffItems, Is.SupersetOf(new[] { "badge:owner", "badge:ultimate", "badge:coadmin", "badge:admin", "badge:mod", "tool:kick", "tool:gooby", "skin:furas" }));
            Assert.That(r.ScoreRecords, Is.EquivalentTo(new[] { "lasttile", "range" })); Assert.That(r.ReservedNames, Does.Contain("zbyniu"));
        }
    }
}
