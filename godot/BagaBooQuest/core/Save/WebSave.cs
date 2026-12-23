using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Save
{
    public enum WebSaveState { Empty, Ok, Legacy, Broken, Tampered }

    /// <summary>Odczyt formatu bagaboo_save_v1 z wersji WWW (core/economy.js).</summary>
    public static class WebSave
    {
        const string Salt = "bgb-vr-2026-salt";
        /// <summary>Suma z core/economy.js: wykrywa przypadkowe uszkodzenie, nie jest zabezpieczeniem przed oszustwem.</summary>
        public static string Checksum(string text)
        {
            uint h = 2166136261;
            foreach (char c in Salt) h = unchecked((h ^ c) * 16777619);
            foreach (char c in text) h = unchecked((h ^ c) * 16777619);
            var s = new StringBuilder();
            do { s.Insert(0, "0123456789abcdefghijklmnopqrstuvwxyz"[(int)(h % 36)]); h /= 36; } while (h > 0);
            return s.ToString();
        }
        public static JToken Parse(string text)
        {
            using (var r = new JsonTextReader(new StringReader(text)) { DateParseHandling = DateParseHandling.None, MaxDepth = 32 })
            {
                var t = JToken.ReadFrom(r);
                while (r.Read()) if (r.TokenType != JsonToken.Comment) throw new JsonReaderException("trailing data");
                return t;
            }
        }
        public static WebSaveState Read(string raw, out JObject data)
        {
            data = null;
            if (string.IsNullOrEmpty(raw)) return WebSaveState.Empty;
            JObject o;
            try { o = Parse(raw) as JObject; } catch (JsonException) { return WebSaveState.Broken; }
            if (o == null) return WebSaveState.Broken;
            if (!(o["d"] is JObject d) || o["s"] == null) { data = o; return WebSaveState.Legacy; }
            // Podpis liczony jest z dokładnego tekstu JSON.stringify(d), więc bierzemy go wprost z pliku zamiast formatować liczby od nowa
            var m = Regex.Match(raw, "\\A\\{\"d\":(.*),\"s\":\"([0-9a-z]+)\"\\}\\s*\\z", RegexOptions.Singleline);
            if (!m.Success || Checksum(m.Groups[1].Value) != m.Groups[2].Value) return WebSaveState.Tampered;
            data = d;
            return WebSaveState.Ok;
        }
    }

    /// <summary>To, co import musi wiedzieć o grze (z danych wygenerowanych z rejestru i katalogu).</summary>
    public sealed class ImportRules
    {
        public HashSet<string> Items = new HashSet<string>();         // "slot:id" z katalogu
        public HashSet<string> StaffItems = new HashSet<string>();    // przedmioty nadawane z uprawnień: nigdy z pliku
        public HashSet<string> ScoreRecords = new HashSet<string>();  // rekordy, w których więcej = lepiej
        public HashSet<string> ReservedNames = new HashSet<string>(); // małymi literami
    }

    /// <summary>
    /// Import postępu z przeglądarki. Łączy dwa zapisy regułą "lepsza wartość wygrywa", nigdy nie dodaje walut do siebie
    /// i nie wypłaca nagród, więc powtórzony import niczego nie zmienia. Hasła, tokeny, klucze i uprawnienia są pomijane.
    /// </summary>
    public static class WebImport
    {
        static readonly string[] MaxNumbers = { "wallet", "earned", "questsDone", "bonusDays", "dailyRuns", "raceWins", "hideseekWins", "bananaWins", "wellWins", "silenceWins", "mazeWins", "giftsSent" };
        static readonly string[] Flags = { "achievements", "nmWins", "dailyDone" };
        static readonly string[] Modules = { "gta", "annex", "pet", "hale", "mshop", "board", "treasure", "home", "deep", "racing", "mlab", "bestiary", "secrets", "eggs", "chest", "ny" };
        static readonly string[] Slots = { "skin", "badge", "tool", "mskin", "hat", "glasses", "mask", "sleeve", "gloves", "pethat", "petneck", "emote" };
        static readonly Regex Secret = new Regex("^pass(word|wd|phrase)?$|^pin$|token|secret_?key|session|cookie|^auth|priv|jwk|staff|^ranks?$|^roles?$|admin|^perm", RegexOptions.IgnoreCase);
        const double MaxNumber = 1e12;

        /// <summary>Zwraca nowy zapis; changes to podgląd dla gracza (co i na co się zmieni).</summary>
        public static JObject Merge(JObject current, JObject web, ImportRules rules, out List<string> changes)
        {
            var o = (JObject)current.DeepClone(); changes = new List<string>();
            foreach (var k in MaxNumbers) if (Number(web[k], out double v) && v > Get(o, k)) o[k] = Num(v);
            MergeMap(o, web, "best", (a, b) => Math.Max(a, b));
            MergeMap(o, web, "stats", (a, b) => Math.Max(a, b));
            MergeMap(o, web, "records", null, rules.ScoreRecords);
            foreach (var k in Flags)
                if (web[k] is JObject from) foreach (var p in from.Properties()) if (SafeKey(p.Name) && Truthy(p.Value) && !Truthy(Map(o, k)[p.Name])) Map(o, k)[p.Name] = true;
            if (web["diff"] is JObject diff) foreach (var p in diff.Properties()) if (SafeKey(p.Name) && Map(o, "diff")[p.Name] == null && new[] { "easy", "normal", "nightmare" }.Contains(Text(p.Value))) Map(o, "diff")[p.Name] = Text(p.Value);
            MergeTop(o, web, rules);

            var owned = o["owned"] as JArray ?? new JArray(); o["owned"] = owned;
            var have = new HashSet<string>(owned.Select(Text));
            if (web["owned"] is JArray items) foreach (var i in items.Select(Text)) if (i != null && rules.Items.Contains(i) && !rules.StaffItems.Contains(i) && have.Add(i)) owned.Add(i);
            if (web["equipped"] is JObject eq && !(current["equipped"] is JObject ce && ce.HasValues))
                foreach (var s in Slots) { string id = Text(eq[s]); if (id != null && have.Contains(s + ":" + id)) Map(o, "equipped")[s] = id; }
            if (web["profile"] is JObject profile)
            {
                string name = Regex.Replace(Text(profile["name"]) ?? "", "[^A-Za-z0-9_-]", ""), color = Text(profile["color"]);
                if (name.Length > 16) name = name.Substring(0, 16);
                if (name.Length > 0 && Map(o, "profile")["name"] == null && !rules.ReservedNames.Contains(name.ToLowerInvariant())) Map(o, "profile")["name"] = name;
                if (color != null && Map(o, "profile")["color"] == null && Regex.IsMatch(color, "\\A#[0-9a-fA-F]{6}\\z")) Map(o, "profile")["color"] = color;
            }
            foreach (var k in Modules) if (o[k] == null && web[k] is JContainer module) o[k] = Strip(module);
            if (Truthy(web["tutorialDone"])) o["tutorialDone"] = true;

            foreach (var p in o.Properties()) if (!JToken.DeepEquals(p.Value, current[p.Name])) changes.Add(p.Name + ": " + Short(current[p.Name]) + " -> " + Short(p.Value));
            return o;
        }

        static void MergeTop(JObject o, JObject web, ImportRules rules)
        {
            if (!(web["top"] is JObject top)) return;
            foreach (var p in top.Properties())
            {
                if (!SafeKey(p.Name) || !(p.Value is JArray list)) continue;
                var times = new List<double>();
                foreach (var t in list.Concat(Map(o, "top")[p.Name] as JArray ?? new JArray())) if (Number(t, out double v) && v > 0 && !times.Contains(v)) times.Add(v);
                times.Sort(); if (rules.ScoreRecords.Contains(p.Name)) times.Reverse();
                if (times.Count > 0) Map(o, "top")[p.Name] = new JArray(times.Take(5).Select(Num));
            }
        }
        static void MergeMap(JObject o, JObject web, string key, Func<double, double, double> pick, HashSet<string> higherWins = null)
        {
            if (!(web[key] is JObject from)) return;
            foreach (var p in from.Properties())
            {
                if (!SafeKey(p.Name) || !Number(p.Value, out double v)) continue;
                var into = Map(o, key);
                if (!Number(into[p.Name], out double old)) { into[p.Name] = Num(v); continue; }
                double best = pick != null ? pick(old, v) : higherWins.Contains(p.Name) ? Math.Max(old, v) : Math.Min(old, v);
                if (best != old) into[p.Name] = Num(best);
            }
        }
        static JObject Map(JObject o, string key) { if (!(o[key] is JObject m)) o[key] = m = new JObject(); return m; }
        static double Get(JObject o, string key) => Number(o[key], out double v) ? v : 0;
        static bool Number(JToken t, out double v)
        {
            v = 0;
            if (t == null || (t.Type != JTokenType.Integer && t.Type != JTokenType.Float)) return false;
            v = (double)t;
            return JsMath.Fin(v) && v >= 0 && v <= MaxNumber;
        }
        static JValue Num(double v) => v == Math.Floor(v) ? new JValue((long)v) : new JValue(v);
        static string Text(JToken t) => t != null && t.Type == JTokenType.String ? (string)t : null;
        static bool Truthy(JToken t) => t != null && (t.Type == JTokenType.Boolean ? (bool)t : Number(t, out double v) && v > 0);
        static bool SafeKey(string k) => k.Length <= 80 && !Secret.IsMatch(k);
        static JToken Strip(JToken t)
        {
            if (t is JObject o) { var r = new JObject(); foreach (var p in o.Properties()) if (SafeKey(p.Name)) r[p.Name] = Strip(p.Value); return r; }
            return t is JArray a ? new JArray(a.Select(Strip)) : t.DeepClone();
        }
        static string Short(JToken t)
        {
            if (t == null) return "-";
            if (t is JContainer c) return c.Count + " entries";
            string s = t.ToString(Formatting.None); return s.Length > 40 ? s.Substring(0, 40) : s;
        }
    }
}
