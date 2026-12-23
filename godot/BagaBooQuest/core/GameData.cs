using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core.Save;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core
{
    /// <summary>Dane z oryginalnego rejestru i katalogów (Resources/game-data.json, generuje tools/quest3/export-data.mjs).</summary>
    public sealed class GameData
    {
        public sealed class Level { public string Id, Name, Kind, Light, Theme, RecordName; public bool Difficulty, Hidden, Score; }
        public readonly JObject Raw;
        public readonly IReadOnlyList<Level> Levels;

        public GameData(string json)
        {
            Raw = (JObject)WebSave.Parse(json);
            Levels = Raw["levels"].Select(l => new Level { Id = (string)l["id"], Name = (string)l["name"], Kind = (string)l["kind"], Light = (string)l["light"], Theme = (string)l["theme"], RecordName = (string)l["rec"], Difficulty = l["diff"] != null, Hidden = l["hidden"] != null, Score = l["score"] != null }).ToList();
        }
        public IEnumerable<Level> Playable => Levels.Where(l => l.Kind != "virtual");

        public ImportRules ImportRules()
        {
            var r = new ImportRules();
            foreach (var i in Raw["catalog"]) { string key = (string)i["slot"] + ":" + (string)i["id"]; r.Items.Add(key); if (i["staff"] != null) r.StaffItems.Add(key); }
            foreach (var l in Raw["records"]) if (l["score"] != null) r.ScoreRecords.Add((string)l["id"]);
            foreach (var n in Raw["reservedNicks"]) r.ReservedNames.Add((string)n);
            return r;
        }
    }
}
