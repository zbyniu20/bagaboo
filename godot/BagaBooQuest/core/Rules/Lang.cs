using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;

namespace BagaBoo.Core.Rules
{
    /// <summary>
    /// Języki gry. Cała gra mówi po angielsku, a tekst tłumaczymy dopiero przy wyświetleniu, więc zasady i sieć nie wiedzą o językach.
    /// Pliki lang/*.txt mają te same wiersze w tej samej kolejności: pierwszy to nazwa języka, # zaczyna dział. {0}, {1}... to wstawki, np. liczba albo nick.
    /// </summary>
    public sealed class Lang
    {
        public static readonly string[] Ids = { "en", "pl", "de", "es", "fr", "it", "pt" }; public const string Default = "en"; const int Remember = 1500;
        sealed class Pattern { public string[] Parts; public int[] Slots; public string To; public int Weight; }
        readonly Dictionary<string, string> exact = new Dictionary<string, string>(), seen = new Dictionary<string, string>(); readonly List<Pattern> patterns = new List<Pattern>(); public string Id { get; } public string Name { get; }
        /// <summary>Teksty bez tłumaczenia, które ktoś chciał pokazać (do testów).</summary>
        public readonly HashSet<string> Missing = new HashSet<string>();

        public Lang(string id, string english, string other)
        {
            Id = id; var a = Lines(english); var b = Lines(other); if (a.Length != b.Length) throw new FormatException("lang " + id + ": " + b.Length + " z " + a.Length); Name = b[0]; if (id == Default) return;
            for (int i = 1; i < a.Length; i++) { if (a[i].StartsWith("#")) continue; if (!a[i].Contains("{0}")) { exact[a[i]] = b[i]; continue; } var (parts, slots) = Cut(a[i]); patterns.Add(new Pattern { Parts = parts, Slots = slots, To = b[i], Weight = parts.Sum(p => p.Length) }); }
            patterns.Sort((x, y) => y.Weight - x.Weight);   // najdokładniejszy wzór wygrywa
        }
        public static string[] Lines(string text) => text.Replace("\r", "").TrimEnd('\n').Split('\n').Select(l => l.Replace("\\n", "\n")).ToArray();
        static (string[], int[]) Cut(string s)
        {
            var parts = new List<string>(); var slots = new List<int>(); int at = 0; for (int i; (i = s.IndexOf('{', at)) >= 0 && i + 2 < s.Length && s[i + 2] == '}'; at = i + 3) { parts.Add(s.Substring(at, i - at)); slots.Add(s[i + 1] - '0'); } parts.Add(s.Substring(at)); return (parts.ToArray(), slots.ToArray());
        }
        public string T(string s)
        {
            if (Id == Default || string.IsNullOrEmpty(s)) return s; if (exact.TryGetValue(s, out var r) || seen.TryGetValue(s, out r)) return r; r = Find(s); if (seen.Count >= Remember) seen.Clear(); return seen[s] = r;
        }
        string Find(string s)
        {
            if (s.Contains("   ")) return string.Join("   ", s.Split(new[] { "   " }, StringSplitOptions.None).Select(T)); foreach (var p in patterns) if (Match(p, s) is { } v) { var b = new StringBuilder(p.To); for (int i = 0; i < v.Length; i++) b.Replace("{" + p.Slots[i] + "}", T(v[i])); return b.ToString(); }
            if (s.Any(char.IsLetter)) Missing.Add(s); return s;
        }
        static string[] Match(Pattern p, string s)
        {
            if (!s.StartsWith(p.Parts[0], StringComparison.Ordinal)) return null; int at = p.Parts[0].Length, n = p.Slots.Length; var v = new string[n];
            for (int i = 0; i < n; i++) { string next = p.Parts[i + 1]; int end = i == n - 1 ? s.EndsWith(next, StringComparison.Ordinal) ? s.Length - next.Length : -1 : s.IndexOf(next, Math.Min(s.Length, at + 1), StringComparison.Ordinal); if (end <= at) return null; v[i] = s.Substring(at, end - at); at = end + next.Length; } return v;
        }
    }
}
