using System;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>Trudność poziomu (DIFFS z core/economy.js). Respawns = null: bez limitu powrotów do punktu kontrolnego.</summary>
    public sealed class Difficulty
    {
        public readonly string Id, Name; public readonly double Speed, Grace, Reward; public readonly bool Checkpoints; public readonly int? Respawns;
        Difficulty(string id, string name, double speed, double grace, bool checkpoints, int? respawns, double reward) { Id = id; Name = name; Speed = speed; Grace = grace; Checkpoints = checkpoints; Respawns = respawns; Reward = reward; }
        public static readonly Difficulty Easy = new Difficulty("easy", "Easy", .8, 1.5, true, null, .5), Normal = new Difficulty("normal", "Normal", 1, 1, true, 3, 1), Nightmare = new Difficulty("nightmare", "Nightmare", 1.25, .6, false, null, 1.5);
        public static Difficulty Of(string id) => id == "easy" ? Easy : id == "nightmare" ? Nightmare : Normal;
        public static Difficulty For(JObject save, string level) => Of(save["diff"] is JObject d && d[level]?.Type == JTokenType.String ? (string)d[level] : null);
        public static void Set(JObject save, string level, string id) { if (!(save["diff"] is JObject d)) save["diff"] = d = new JObject(); d[level] = Of(id).Id; }
    }

    /// <summary>Nagroda za przejście poziomu i rekord czasu (levelReward, recordTime z core/economy.js) dla biegu bez mutatora.</summary>
    public static class LevelReward
    {
        public const int RepeatLimit = 3;
        public struct Result { public int Amount, NightmareBonus, DailyBonus; public bool First, LimitReached; }

        static double Num(JToken t) => t != null && (t.Type == JTokenType.Integer || t.Type == JTokenType.Float) ? (double)t : 0;
        static JObject Child(JObject o, string key) { if (!(o[key] is JObject c)) o[key] = c = new JObject(); return c; }

        /// <param name="dailyDate">Data Daily Run (UTC), gdy bieg był w dzisiejszym układzie; inaczej null.</param>
        /// <param name="today">Dzień gracza w postaci klucza todayKey; zmiana dnia zeruje licznik powtórek.</param>
        public static Result Give(JObject save, string level, int first, int repeat, string today, long nowMs, string dailyDate = null)
        {
            var df = Difficulty.For(save, level); string key = level + "Wins"; int wins = (int)Num(save[key]); save[key] = wins + 1; var r = new Result { First = wins == 0 }; int amount = 0;
            if (wins == 0) amount = first;
            else
            {
                var daily = Child(save, "daily"); if ((string)daily["date"] != today) save["daily"] = daily = new JObject { ["date"] = today };
                var repeats = Child(daily, "repeats"); int n = (int)Num(repeats[level]); if (n < RepeatLimit) { repeats[level] = n + 1; amount = repeat; }
            }
            r.Amount = (int)JsMath.Round(amount * df.Reward); r.LimitReached = r.Amount <= 0; Add(save, r.Amount);
            if (df == Difficulty.Nightmare) { var nm = Child(save, "nmWins"); if (Num(nm[level]) == 0) { nm[level] = nowMs; r.NightmareBonus = (int)JsMath.Round(first * .5); Add(save, r.NightmareBonus); } }
            if (dailyDate != null) { var done = Daily.Pruned(save, "dailyDone", dailyDate); string k = Daily.Key(level, df, dailyDate); if (Num(done[k]) == 0) { done[k] = 1; save["dailyRuns"] = Num(save["dailyRuns"]) + 1; r.DailyBonus = (int)JsMath.Round(first * .3 * df.Reward); Add(save, r.DailyBonus); } }
            return r;
        }
        internal static void Add(JObject save, double n) { if (!(n > 0)) return; save["wallet"] = Num(save["wallet"]) + n; save["earned"] = Num(save["earned"]) + n; }

        /// <summary>Wynik punktowy (im więcej, tym lepiej); true = poprawiony rekord, pierwszy wynik nie jest ogłaszany.</summary>
        public static bool Score(JObject save, string level, int score) { var r = Child(save, "records"); bool had = r[level] != null; if (had && score <= Num(r[level])) return false; r[level] = score; return had; }
        /// <summary>Zapisuje czas; true = nowy rekord. Easy nie liczy się do rekordów, Nightmare ma osobny klucz.</summary>
        public static bool Record(JObject save, string level, double seconds, string dailyDate = null)
        {
            var df = Difficulty.For(save, level); if (df == Difficulty.Easy) return false; string key = df == Difficulty.Nightmare ? level + "_nm" : level; double shown = JsMath.Round(seconds * 10) / 10;
            if (dailyDate != null) { var days = Daily.Pruned(save, "dailyTop", dailyDate); key = Daily.Key(level, df, dailyDate); var had = (days[key] as JArray ?? new JArray()).Select(Num).ToArray(); days[key] = new JArray(had.Append(shown).OrderBy(v => v).Take(5)); return had.Length == 0 || shown < had[0]; }
            var all = Child(save, "top"); all[key] = new JArray((all[key] as JArray ?? new JArray()).Select(Num).Append(shown).OrderBy(v => v).Take(5));
            var records = Child(save, "records"); if (records[key] != null && seconds >= Num(records[key])) return false;
            records[key] = shown; return true;
        }
        /// <summary>Najlepsze czasy, od najkrótszego.</summary>
        public static double[] Top(JObject save, string level, string dailyDate = null) { var df = Difficulty.For(save, level); var l = dailyDate != null ? save["dailyTop"]?[Daily.Key(level, df, dailyDate)] : save["top"]?[df == Difficulty.Nightmare ? level + "_nm" : level]; return l is JArray a ? a.Select(Num).Where(v => v > 0).ToArray() : Array.Empty<double>(); }
    }
}
