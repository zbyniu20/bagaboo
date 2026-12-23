using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using BagaBoo.Core.Rules;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    public class LangTests
    {
        static string File_(string id) => File.ReadAllText(Path.Combine(GoldenFile.Project, "lang", id + ".txt")); static Lang Load(string id) => new Lang(id, File_("en"), File_(id));
        static string[] Slots(string s) => Regex.Matches(s, @"\{\d\}").Cast<Match>().Select(m => m.Value).OrderBy(x => x).ToArray();

        [Test]
        public void EveryLanguageHasTheSameLinesSectionsAndSlots()
        {
            var en = Lang.Lines(File_("en")); Assert.That(en.Where(l => !l.StartsWith("#")).GroupBy(l => l).Where(g => g.Count() > 1).Select(g => g.Key), Is.Empty, "powtórzone teksty");
            foreach (string id in Lang.Ids) { var b = Lang.Lines(File_(id)); Assert.That(b.Length, Is.EqualTo(en.Length), id); for (int i = 0; i < en.Length; i++) { Assert.That(b[i].Trim(), Is.Not.Empty, id + ":" + (i + 1)); Assert.That(b[i].StartsWith("#"), Is.EqualTo(en[i].StartsWith("#")), id + ":" + (i + 1)); if (en[i].StartsWith("#")) Assert.That(b[i], Is.EqualTo(en[i])); Assert.That(Slots(b[i]), Is.EqualTo(Slots(en[i])), id + ":" + (i + 1)); } }
            Assert.That(Directory.GetFiles(Path.Combine(GoldenFile.Project, "lang"), "*.txt").Select(Path.GetFileNameWithoutExtension), Is.EquivalentTo(Lang.Ids));
        }
        [Test]
        public void EnglishIsTheDefaultAndStaysUntouched() { Assert.That(Lang.Default, Is.EqualTo("en")); Assert.That(Lang.Ids[0], Is.EqualTo("en")); var l = Load("en"); Assert.That(l.T("Checkpoint saved"), Is.EqualTo("Checkpoint saved")); }
        [Test]
        public void SentencesWithNumbersAndNamesAreTranslated()
        {
            var l = Load("pl"); Assert.That(l.T("Ola declined. Invites left: 2."), Is.EqualTo("Ola odrzuca zaproszenie. Pozostało: 2.")); Assert.That(l.T("+50 Bones: first escaping the hospital [Nightmare]"), Is.EqualTo("+50 Bones: ucieczka ze szpitala, pierwszy raz [Koszmar]")); Assert.That(l.T("Keycards 1/3   NIGHTMARE   Starts in 4"), Is.EqualTo("Karty 1/3   KOSZMAR   Start za 4"));
            Assert.That(l.T("Difficulty: Easy"), Is.EqualTo("Trudność: Łatwy")); Assert.That(l.T("Ola"), Is.EqualTo("Ola")); Assert.That(l.Missing, Does.Contain("Ola")); Assert.That(l.T("The Maze"), Is.EqualTo("The Maze"), "nazwy miejsc zostają"); Assert.That(l.T("+5 Bones: x"), Is.EqualTo("+5 Bones: x")); Assert.That(l.T("{0} joined"), Is.EqualTo("{0} dołącza"));
        }
        /// <summary>Karta każdego przeniesionego miejsca i komunikaty jego zasad są przetłumaczone; nowy poziom bez tłumaczeń nie przejdzie.</summary>
        [Test]
        public void EveryPlayablePlaceIsTranslated()
        {
            var en = new HashSet<string>(Lang.Lines(File_("en"))); var cards = (JObject)JObject.Parse(File.ReadAllText(Path.Combine(GoldenFile.Project, "game-data.json")))["cards"]; int n = 0;
            foreach (var c in cards.Properties()) { if (!Hunt.IsHunt(c.Name) && !new[] { "maze", "lasttile", "redlight", "lava" }.Contains(c.Name)) continue; n++; foreach (var t in new[] { c.Value["place"], c.Value["goal"], c.Value["watch"] }.Concat(c.Value["how"])) Assert.That(en, Does.Contain((string)t), c.Name); } Assert.That(n, Is.GreaterThanOrEqualTo(10));
            var known = Lang.Lines(File_("en")).Select(l => Regex.Replace(l, @"\{\d\}", "")).ToArray(); foreach (string file in new[] { "HuntLevel", "MazeLevel", "LastTileLevel", "LavaLevel", "RedLightLevel" }) foreach (Match m in Regex.Matches(File.ReadAllText(Path.Combine(GoldenFile.Project, "game", file + ".cs")), @"(?:Toast\(\$?|Hud\.Show\([^""]*)""([A-Z][^""{]{6,})")) Assert.That(known.Any(k => k.StartsWith(m.Groups[1].Value.TrimEnd().Substring(0, 6))), file + ": " + m.Groups[1].Value);
        }
    }
}
