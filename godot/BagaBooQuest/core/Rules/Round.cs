using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>Kto gra razem w tym miejscu. Numery graczy są numerami miejsc w pokoju, gospodarz ma 0; w grze solo gracz też ma 0.</summary>
    public interface IParty
    {
        bool Solo { get; } int Me { get; }
        /// <summary>Kto liczy rundę w tym miejscu: gospodarz pokoju, a bez niego obecny gracz o najniższym numerze.</summary>
        int Lead { get; }
        /// <summary>Wszyscy w tym samym miejscu, razem z nami.</summary>
        IReadOnlyList<int> Here { get; }
        Vec3d? Head(int slot);
        void Send(JObject data);
        double Random();
    }

    /// <summary>Wspólna część trybów rundowych (core/roundkit.js): rundę liczy prowadzący (IParty.Lead) i rozsyła ją 5 razy na sekundę; gdy zamilknie, każdy liczy sam, jak gracz solo.</summary>
    public abstract class Round
    {
        public const double SendEvery = 0.2, HostTimeout = 1.5;
        protected readonly IParty Party; double lastHost = -10, sendIn; (bool, int, int) seat; bool Guest => Party.Lead != Party.Me;
        public double Clock { get; private set; } public double T; public string Phase = "wait"; public bool Alone = true;
        /// <summary>Gdzie przenieść gracza.</summary>
        public Action<Vec3d> Move = _ => { };
        protected Round(IParty party) { Party = party; seat = (party.Solo, party.Lead, party.Me); }

        public bool Authority => !Guest || Clock - lastHost >= HostTimeout;
        protected double SinceHost => Clock - lastHost;
        protected IReadOnlyList<int> Players() => Party.Solo || Guest ? new[] { Party.Me } : Party.Here;
        protected double Spread(double r) => (Party.Random() * 2 - 1) * r;

        public void Update(double dt, Vec3d me)
        {
            Clock += dt; var now = (Party.Solo, Party.Lead, Party.Me); if (now != seat) { seat = now; lastHost = -10; Reset(); }   // zmiana prowadzącego albo gospodarza (nowe numery graczy): runda zaczyna się od nowa
            bool auth = Authority; if (auth) Think(dt); if (auth && !Party.Solo && !Guest) { sendIn -= dt; if (sendIn <= 0) { sendIn = SendEvery; Party.Send(State()); } } Step(dt, me, auth);
        }
        public void Receive(JObject m, int from)
        {
            if (m == null) return; string k = Str(m["k"]); if (!Guest) { if (!Party.Solo && Party.Here.Contains(from)) FromGuest(k, m, from); return; } if (k != "st" || from != Party.Lead) return; lastHost = Clock; FromHost(m);
        }
        protected abstract void Reset(); protected abstract void Think(double dt); protected abstract void Step(double dt, Vec3d me, bool authority);
        protected abstract JObject State(); protected abstract void FromHost(JObject m); protected virtual void FromGuest(string k, JObject m, int from) { }

        protected static string Str(JToken t) => t?.Type == JTokenType.String ? (string)t : "";
        protected static double Num(JToken t, double min, double max) => t is JValue v && (v.Value is long || v.Value is double) && JsMath.Fin(Convert.ToDouble(v.Value)) ? JsMath.Clamp(Convert.ToDouble(v.Value), min, max) : min;
        protected static List<int> Slots(JToken t) => t is JArray a ? a.OfType<JValue>().Where(v => v.Value is long n && n >= 0 && n < 10).Select(v => (int)(long)v.Value).Distinct().ToList() : new List<int>();
    }

    /// <summary>Fazy biegu i wyniki: core/racelogic.js oraz straż mety z core/netguard.js.</summary>
    public static class RaceLogic
    {
        public const double FinishTolerance = 4;
        public static (string phase, double t, string ev) StepPhase(string phase, double t, double dt, string play, double countdown, double roundMax, double results, double wait, bool allFinished)
        {
            double left = t - dt;
            if (phase == "wait") return left <= 0 ? ("countdown", countdown, "countdown") : (phase, left, null);
            if (phase == "countdown") return left <= 0 ? (play, roundMax, "play") : (phase, left, null);
            if (phase == play) return left <= 0 || allFinished ? ("results", results, "results") : (phase, left, null);
            if (phase == "results") return left <= 0 ? ("wait", wait, "wait") : (phase, left, null);
            return (phase, left, null);
        }
        public static (string kind, int place, double time) Outcome(IList<int> order, int total, IDictionary<int, double> times, double par, int me)
        {
            int mine = order.IndexOf(me); if (total >= 2) return mine == 0 ? ("won", 1, 0) : mine > 0 ? ("place", mine + 1, 0) : ("dnf", 0, 0.0);
            return mine == 0 ? (times[me] <= par ? "par" : "slow", 0, times[me]) : ("timeout", 0, 0.0);
        }
        public static int Reward(string kind, int win = 200, int par = 150) => kind == "won" ? win : kind == "par" ? par : 0;
        public static bool PastFinish(Vec3d? head, double lineZ) => head is Vec3d h && JsMath.Fin(h.X) && JsMath.Fin(h.Y) && JsMath.Fin(h.Z) && h.Z < lineZ + FinishTolerance;
    }
}
