using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>Daily Run (core/economy.js): jeden układ na dzień UTC, osobna lista czasów i jednorazowy bonus.</summary>
    public static class Daily
    {
        public static readonly string[] Levels = { "maze", "well", "memory" };
        public static string Date(DateTime utc) => utc.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        static uint Hash(string s) { uint h = 2166136261; foreach (char c in s) { h ^= c; h *= 16777619; } return h; }
        public static uint Seed(string level, string date) => Hash("daily-" + level + "-" + date) % 1000000000;
        public static bool Is(string level, uint seed, string date) => Levels.Contains(level) && seed == Seed(level, date);
        public static bool On(JObject save, string level) => Levels.Contains(level) && save["dailyMode"]?[level]?.Type == JTokenType.Boolean && (bool)save["dailyMode"][level];
        public static void Set(JObject save, string level, bool on) { if (!Levels.Contains(level)) return; if (!(save["dailyMode"] is JObject m)) save["dailyMode"] = m = new JObject(); m[level] = on; }
        public static string Key(string level, Difficulty d, string date) => "daily:" + level + ":" + date + ":" + d.Id;
        internal static JObject Pruned(JObject save, string name, string date) { if (!(save[name] is JObject o)) save[name] = o = new JObject(); foreach (var p in o.Properties().Where(p => p.Name.StartsWith("daily:") && !p.Name.Contains(":" + date + ":")).ToArray()) p.Remove(); return o; }
    }

    /// <summary>Listy terminali z sal Levels i Games (LV_ALL i MODES oryginału) oraz wybór gracza.</summary>
    public sealed class Halls
    {
        public sealed class Entry { public string Target, Label, Type, Message, Wing, Color; public int Threat; public bool Season, Secret; public string[] Lines; }
        public sealed class Wing { public string Id, Title, Sub, Color; }
        public readonly IReadOnlyList<Entry> Levels, Modes; public readonly IReadOnlyList<Wing> Wings; readonly HashSet<string> mutable; readonly Dictionary<string, string> mutators = new Dictionary<string, string>();
        public Halls(GameData data)
        {
            var h = data.Raw["halls"]; Entry Read(JToken e) => new Entry { Target = (string)e["target"], Label = (string)e["label"], Type = (string)e["type"], Message = (string)e["msg"], Wing = (string)e["cat"], Color = (string)e["color"], Threat = (int?)e["threat"] ?? 0, Season = (bool?)e["season"] == true, Secret = (bool?)e["secret"] == true, Lines = e["desc"].Select(v => (string)v).ToArray() };
            Levels = h["levels"].Select(Read).ToArray(); Modes = h["modes"].Select(Read).ToArray(); Wings = ((JObject)h["wings"]).Properties().Select(p => new Wing { Id = p.Name, Title = (string)p.Value["title"], Sub = (string)p.Value["sub"], Color = (string)p.Value["color"] }).ToArray(); mutable = new HashSet<string>(h["mutable"].Select(v => (string)v));
        }
        /// <summary>Krampus' Workshop jest otwarty od 1 do 23 grudnia czasu UTC (core/xmaslogic.js).</summary>
        public static bool Christmas(DateTime utc) => utc.Month == 12 && utc.Day <= 23;
        public IEnumerable<Entry> Open(DateTime utc) => Levels.Where(l => !l.Season || Christmas(utc));
        /// <summary>Mutator działa tylko w tej sesji i nie zapisuje się.</summary>
        public string Mutator(string level) => mutators.TryGetValue(level, out var m) ? m : "off";
        public bool CanMutate(string level) => mutable.Contains(level);
        public void CycleMutator(string level) { if (CanMutate(level)) mutators[level] = Visit.NextMutator(Mutator(level)); }
    }
}
