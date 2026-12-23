using System;
using System.Collections.Generic;
using System.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>Mnożniki nastroju lub mutatora z core/mutators.js (1 = bez zmian).</summary>
    public sealed class VisitModifier
    {
        public string Id, Name; public double Events = 1, Whisper = 1, Hear = 1, Hemi = 1, Fog = 1;
        public static readonly VisitModifier Dark = new VisitModifier { Id = "dark", Name = "Pitch black", Hemi = 0.6, Fog = 1.25 };
        public static readonly VisitModifier Loud = new VisitModifier { Id = "loud", Name = "Restless", Events = 2.2, Hear = 1.5, Whisper = 1.7 };
        public static readonly VisitModifier Calm = new VisitModifier { Id = "calm", Name = "quiet", Events = 0.55, Whisper = 0.7 };
        public static readonly VisitModifier Even = new VisitModifier { Id = "even" };
        public static readonly VisitModifier Uneasy = new VisitModifier { Id = "uneasy", Name = "uneasy", Events = 1.4, Whisper = 1.8 };
        public static readonly VisitModifier Restless = new VisitModifier { Id = "restless", Name = "restless", Events = 1.8, Whisper = 1.3 };
    }

    /// <summary>Jedna wizyta w poziomie: wybrany mutator (bez nagród i rekordów) albo losowy nastrój.</summary>
    public sealed class Visit
    {
        static readonly string[] MutatorLevels = { "hospital", "cemetery", "catacombs", "nursery", "laundry", "hotel", "furas", "room000", "biolab", "metro", "krampus", "scarygta" };
        public readonly VisitModifier Mutator, Mood;
        public bool GivesRewards => Mutator == null;
        public static bool MutatorAllowed(string level, bool daily) => MutatorLevels.Contains(level) && !daily;
        public static string NextMutator(string id) => id == "dark" ? "loud" : id == "loud" ? "off" : "dark";
        public static VisitModifier RollMood(double r)
        {
            foreach (var (m, w) in new[] { (VisitModifier.Calm, 0.2), (VisitModifier.Even, 0.4), (VisitModifier.Uneasy, 0.2), (VisitModifier.Restless, 0.2) }) { r -= w; if (r <= 0) return m; }
            return VisitModifier.Even;
        }
        public Visit(string level, bool daily, string mutatorChoice, Func<double> random)
        {
            if (MutatorAllowed(level, daily)) Mutator = mutatorChoice == "dark" ? VisitModifier.Dark : mutatorChoice == "loud" ? VisitModifier.Loud : null;
            Mood = Mutator != null || daily || !MutatorLevels.Contains(level) ? VisitModifier.Even : RollMood(random());
        }
        public double Factor(Func<VisitModifier, double> pick) => (Mutator == null ? 1 : pick(Mutator)) * pick(Mood);
    }

    /// <summary>core/silencelogic.js: krótkie okna ciszy przed atakiem i po długim spokoju. Wycisza tylko ambient i muzykę.</summary>
    public sealed class SilenceWindows
    {
        public const double Dip = 0.08, RisingAt = 0.3, RisingLen = 2.8, CalmTension = 0.08, CalmHold = 55, CalmMin = 4.5, CalmMax = 7, CooldownSec = 45, TauDown = 0.12, TauUp = 0.8;
        public double Gain = 1;
        double prev, t, len, calmT, cooldown; string kind;
        public static bool Allowed(string levelId, bool calm) => !calm && (levelId ?? "").Split('_', ':', '-', '.')[0] != "silence";
        /// <summary>Zwraca null, "start" albo "cue" (daleki dźwięk na końcu spokojnej ciszy).</summary>
        public string Step(double dt, double tension, bool hush, bool enabled, Func<double> random)
        {
            if (!(dt > 0)) return null;
            double a = JsMath.Fin(tension) ? JsMath.Clamp(tension, 0, 1) : 0; string ev = null;
            cooldown = Math.Max(0, cooldown - dt);
            void Start(string k, double seconds) { kind = k; t = 0; len = seconds; calmT = 0; ev = "start"; }
            if (!enabled) { kind = null; t = 0; calmT = 0; }
            else if (kind != null) { t += dt; if (t >= len) { if (kind == "calm") ev = "cue"; kind = null; t = 0; cooldown = CooldownSec; } }
            else if (!hush)
            {
                if (prev < RisingAt && a >= RisingAt) { if (cooldown <= 0) Start("rising", RisingLen); }
                else if (a < CalmTension) { calmT += dt; if (calmT >= CalmHold && cooldown <= 0) Start("calm", CalmMin + (CalmMax - CalmMin) * random()); }
                else calmT = 0;
            }
            prev = a;
            double target = kind != null ? Dip : 1;
            Gain += (target - Gain) * (1 - Math.Exp(-dt / (target < Gain ? TauDown : TauUp)));
            return ev;
        }
    }

    /// <summary>core/memorylogic.js: potwór zapamiętuje ulubioną kryjówkę gracza i czasem ją sprawdza (nie na Easy).</summary>
    public sealed class HideMemory
    {
        public const double MinHideSec = 4, CheckMin = 32, CheckMax = 58, NightmareMul = 0.6; public const int MinHides = 2, MaxSpots = 24;
        readonly SortedDictionary<int, int> hides = new SortedDictionary<int, int>();   // klucze liczbowe rosnąco, jak Object.keys
        readonly Func<double> random; readonly string diff;
        int? spot, last; double spotT, wait; bool counted;
        public int Visits { get; private set; }
        public HideMemory(string difficulty, Func<double> rnd) { diff = difficulty; random = rnd; wait = NextWait(); }
        double NextWait() => (CheckMin + random() * (CheckMax - CheckMin)) * (diff == "nightmare" ? NightmareMul : 1);
        public void Hide(double dt, int? current)
        {
            if (!(dt > 0)) return;
            if (spot != current) { spot = current; spotT = 0; counted = false; }
            if (current == null) return;
            spotT += dt;
            if (counted || spotT < MinHideSec) return;
            counted = true; last = current; hides.TryGetValue(current.Value, out int n);
            if (n > 0 || hides.Count < MaxSpots || hides.ContainsKey(current.Value)) hides[current.Value] = n + 1;
        }
        public int? Favorite()
        {
            int? best = null; int n = 0;
            foreach (var h in hides) if (h.Value >= MinHides && (h.Value > n || (h.Value == n && last == h.Key))) { best = h.Key; n = h.Value; }
            return best;
        }
        /// <summary>Kryjówka, którą potwór ma teraz sprawdzić, albo null.</summary>
        public int? Tick(double dt, bool patrolling)
        {
            if (!(dt > 0) || diff == "easy" || !patrolling) return null;
            wait -= dt; if (wait > 0) return null;
            wait = NextWait(); var f = Favorite();
            if (f != null) { hides[f.Value] = Math.Max(0, hides[f.Value] - 1); Visits++; }
            return f;
        }
    }
}
