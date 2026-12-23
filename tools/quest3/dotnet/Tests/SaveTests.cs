using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core.Save;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    public class SaveTests
    {
        sealed class PowerCut : Exception { }
        /// <summary>Pliki w pamięci; po Budget operacjach "gaśnie prąd", a przerwany Write zostawia połowę pliku.</summary>
        sealed class FlakyFiles : ISaveFiles
        {
            public readonly Dictionary<string, string> Disk = new Dictionary<string, string>(); public int Budget = int.MaxValue;
            void Spend() { if (Budget-- <= 0) throw new PowerCut(); }
            public string Read(string n) => Disk.TryGetValue(n, out var t) ? t : null;
            public void Write(string n, string t) { if (Budget <= 0) Disk[n] = t.Substring(0, t.Length / 2); Spend(); Disk[n] = t; }
            public void Move(string a, string b) { Spend(); Disk[b] = Disk[a]; Disk.Remove(a); }
            public void Delete(string n) { Spend(); Disk.Remove(n); }
        }
        static readonly JToken G = GoldenFile.Load("rules.json")["save"];
        static JObject Data(int wallet) => new JObject { ["wallet"] = wallet, ["best"] = new JObject { ["height"] = 12.25 }, ["name"] = "Małpa 🐒" };

        [Test]
        public void InterruptedSaveNeverLosesProgress()
        {
            for (int cut = 0; cut <= 3; cut++) for (int again = 0; again <= 5; again++)
                {
                    var f = new FlakyFiles(); var s = new SaveStore(f); s.Save(Data(1)); s.Save(Data(2));
                    f.Budget = cut; try { s.Save(Data(3)); } catch (PowerCut) { }
                    f.Budget = int.MaxValue; Assert.That(s.Load(out var d), Is.Not.EqualTo(LoadResult.Unreadable), $"przerwa {cut}");
                    int first = (int)d["wallet"]; Assert.That(first, Is.EqualTo(cut == 0 ? 2 : 3), $"przerwa {cut}");
                    f.Budget = again; try { s.Save(Data(4)); } catch (PowerCut) { }
                    f.Budget = int.MaxValue; s.Load(out d); Assert.That((int)d["wallet"], Is.InRange(first, 4), $"przerwy {cut}, {again}");
                    s.Save(Data(5)); s.Load(out d); Assert.That((int)d["wallet"], Is.EqualTo(5));
                }
        }

        [Test]
        public void DamagedFileFallsBackToTheBackup()
        {
            var f = new FlakyFiles(); var s = new SaveStore(f);
            Assert.That(s.Load(out _), Is.EqualTo(LoadResult.New));
            s.Save(Data(1)); s.Save(Data(2));
            f.Disk["save.json"] = f.Disk["save.json"].Replace("\"wallet\":2", "\"wallet\":999");
            Assert.That(s.Load(out var d), Is.EqualTo(LoadResult.RestoredBackup)); Assert.That((int)d["wallet"], Is.EqualTo(1));
            s.Save(Data(3)); f.Disk["save.json"] = "zepsute"; Assert.That(s.Load(out d), Is.EqualTo(LoadResult.RestoredBackup)); Assert.That((int)d["wallet"], Is.EqualTo(1), "uszkodzony plik nie zastąpił dobrej kopii");
            f.Disk["save.json.bak"] = "{"; Assert.That(s.Load(out _), Is.EqualTo(LoadResult.Unreadable));
        }

        [Test]
        public void UnreadableSaveIsKeptAside()
        {
            var f = new FlakyFiles(); var s = new SaveStore(f); f.Disk["save.json"] = "{\"v\":99,\"n\":7,\"d\":{}}"; string newer = f.Disk["save.json"];
            Assert.That(s.Load(out _), Is.EqualTo(LoadResult.Unreadable)); s.SetAside("x"); s.Save(Data(1)); s.Save(Data(2));
            Assert.That(f.Disk["save.json.x"], Is.EqualTo(newer)); s.Load(out var d); Assert.That((int)d["wallet"], Is.EqualTo(2));
        }

        [Test]
        public void WorksOnARealDisk()
        {
            string dir = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "bagaboo-" + Guid.NewGuid().ToString("N"));
            try { for (int i = 1; i <= 3; i++) new SaveStore(new DiskSaveFiles(dir)).Save(Data(i)); Assert.That(new SaveStore(new DiskSaveFiles(dir)).Load(out var d), Is.EqualTo(LoadResult.Ok)); Assert.That(JToken.DeepEquals(d, Data(3))); }
            finally { System.IO.Directory.Delete(dir, true); }
        }

        [Test]
        public void ReadsTheWebFormat()
        {
            Assert.That(WebSave.Checksum((string)G["text"]), Is.EqualTo((string)G["sig"]));
            Assert.That(WebSave.Read((string)G["good"], out var d), Is.EqualTo(WebSaveState.Ok)); Assert.That((double)d["wallet"], Is.EqualTo(1234.5));
            Assert.That(WebSave.Read((string)G["tampered"], out d), Is.EqualTo(WebSaveState.Tampered)); Assert.That(d, Is.Null);
            Assert.That(WebSave.Read((string)G["legacy"], out d), Is.EqualTo(WebSaveState.Legacy)); Assert.That(d, Is.Not.Null);
            foreach (var bad in new[] { (string)G["broken"], "[1]", "5", "{} {}", new string('[', 5000) }) Assert.That(WebSave.Read(bad, out _), Is.EqualTo(WebSaveState.Broken));
            Assert.That(WebSave.Read("", out _), Is.EqualTo(WebSaveState.Empty));
        }

        static ImportRules Rules() => new ImportRules { Items = new HashSet<string> { "skin:none", "hat:party", "badge:admin", "tool:ban" }, StaffItems = new HashSet<string> { "badge:admin" }, ScoreRecords = new HashSet<string> { "lasttile" }, ReservedNames = new HashSet<string> { "zbyniu" } };

        [Test]
        public void ImportTakesTheBetterValueAndNeverPaysTwice()
        {
            WebSave.Read((string)G["good"], out var web);
            var mine = JObject.Parse("{'wallet':500,'earned':9500,'owned':['skin:none'],'records':{'maze':90,'lasttile':70},'secrets':{'found':['beam'],'paid':[]}}".Replace('\'', '"'));
            var once = WebImport.Merge(mine, web, Rules(), out var changes);
            Assert.That((double)once["wallet"], Is.EqualTo(1234.5)); Assert.That((int)once["earned"], Is.EqualTo(9500));
            Assert.That((double)once["records"]["maze"], Is.EqualTo(90), "krótszy czas"); Assert.That((int)once["records"]["lasttile"], Is.EqualTo(80), "wyższy wynik");
            Assert.That((bool)once["achievements"]["nm_maze"]); Assert.That((string)once["secrets"]["found"][0], Is.EqualTo("beam"), "własny postęp modułu zostaje");
            Assert.That(once["best"]["jumps"], Is.Null, "liczba spoza zakresu odrzucona");
            Assert.That(changes, Is.Not.Empty); Assert.That((int)mine["wallet"], Is.EqualTo(500), "podgląd nie zmienia zapisu");
            var twice = WebImport.Merge(once, web, Rules(), out changes);
            Assert.That(JToken.DeepEquals(once, twice)); Assert.That(changes, Is.Empty);
        }

        [Test]
        public void ImportDropsSecretsAndPermissions()
        {
            WebSave.Read((string)G["good"], out var web);
            web["pet"] = JObject.Parse("{\"name\":\"Bobo\",\"token\":\"a\",\"in\":[{\"password\":\"b\",\"passed\":1}]}"); web["profile"]["name"] = "ZbyNiu"; web["profile"]["pin"] = "1234";
            var o = WebImport.Merge(new JObject(), web, Rules(), out _);
            string text = o.ToString(Formatting.None);
            foreach (var banned in new[] { "admin", "token", "session", "staffBonus", "\"password", "\"pin", "ZbyNiu", "zażółć" }) Assert.That(text, Does.Not.Contain(banned));
            Assert.That((string)o["pet"]["name"], Is.EqualTo("Bobo")); Assert.That((int)o["pet"]["in"][0]["passed"], Is.EqualTo(1), "zwykłe pole zostaje"); Assert.That(o["owned"].Select(x => (string)x), Is.EqualTo(new[] { "skin:none", "hat:party", "tool:ban" })); Assert.That((string)o["equipped"]["hat"], Is.EqualTo("party"));
        }

        [Test]
        public void ImportSurvivesNonsense()
        {
            var o = WebImport.Merge(Data(5), JObject.Parse("{\"wallet\":\"9\",\"earned\":-5,\"owned\":{},\"records\":[1],\"top\":{\"maze\":[null,\"x\",12,12,9]},\"profile\":7,\"gta\":3,\"achievements\":{\"a\":0}}"), Rules(), out _);
            Assert.That((int)o["wallet"], Is.EqualTo(5)); Assert.That(o["gta"], Is.Null); Assert.That(o["top"]["maze"].Select(x => (int)x), Is.EqualTo(new[] { 9, 12 })); Assert.That(o["earned"], Is.Null);
        }

        [Test]
        public void ImportCanBeUndone()
        {
            var s = new SaveStore(new FlakyFiles()); s.Save(Data(1)); s.KeepBeforeImport(Data(1)); s.Save(Data(900));
            Assert.That(s.UndoImport(out var d)); Assert.That((int)d["wallet"], Is.EqualTo(1)); s.Load(out d); Assert.That((int)d["wallet"], Is.EqualTo(1));
            Assert.That(s.UndoImport(out _), Is.False);
        }
    }
}
