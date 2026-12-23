using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>Red Light, Green Light (levels/redlight.js): biegniesz na zielonym, zastygasz na czerwonym. Światłem steruje gospodarz.</summary>
    public sealed class RedLight : Round
    {
        public enum Event { Countdown, Second, Go, Red, Green, Caught, Finished, Over, Cleared }
        public const double StartZ = 20, FinishZ = -48, DollZ = -53, Wait = 12, SoloWait = 4, Count = 3, RoundMax = 150, Grace = 15, Results = 8, Par = 105, RedGrace = 1, MoveSpeed = .8, Penalty = 1.5; public const int Prize = 200, ParPrize = 150;
        public readonly List<int> Order = new List<int>(); public readonly Dictionary<int, double> Times = new Dictionary<int, double>();
        public bool Red { get; private set; } public double MyTime { get; private set; } public bool Done { get; private set; } public int Caught { get; private set; } public double Held { get; private set; } public int Total { get; private set; } = 1;
        /// <summary>Prędkość pozioma gracza, ustawiana przed każdym Update.</summary>
        public double Speed;
        readonly Action<Event, int> emit; int lights, second; double lightT = 3, redAt = -9, startedAt;

        public RedLight(IParty party, Action<Event, int> emit) : base(party) { this.emit = emit; T = Pause; }
        double Pause => Party.Solo ? SoloWait : Wait;
        /// <summary>Gracz stoi: odliczanie przed biegiem albo kara za ruch.</summary>
        public bool Frozen => Phase == "countdown" || (Phase == "play" && Held > 0 && !Done);
        public int Place => Order.IndexOf(Party.Me) + 1;
        public (string kind, int place, double time) Outcome => RaceLogic.Outcome(Order, Total, Times, Par, Party.Me);

        void Light(bool red) { if (Red == red) return; Red = red; if (red) redAt = Clock; emit(red ? Event.Red : Event.Green, 0); }
        void Begin() { Done = false; MyTime = Held = 0; Caught = 0; second = 0; Order.Clear(); Times.Clear(); Red = false; ToStart(); emit(Event.Countdown, 0); }
        void ToStart() => Move(new Vec3d(Spread(11), 1, StartZ + 1.5 + Party.Random() * 2));
        void Go() { startedAt = Clock; emit(Event.Go, 0); }
        void Clear() { Order.Clear(); Times.Clear(); Red = false; emit(Event.Cleared, 0); }
        protected override void Reset() { Phase = "wait"; T = Pause; Clear(); }
        void Finish(int slot, double t) { if (Phase != "play" || Order.Contains(slot)) return; Order.Add(slot); Times[slot] = JsMath.Round(t * 10) / 10; if (Order.Count == 1) T = Math.Min(T, Grace); }

        protected override void Think(double dt)
        {
            if (Phase == "play") { lightT -= dt; if (lightT <= 0) { lights++; Light(!Red); lightT = Red ? 2 + Party.Random() * 1.5 : 2.5 + Party.Random() * 3; } }
            var (ph, t, ev) = RaceLogic.StepPhase(Phase, T, dt, "play", Count, RoundMax, Results, Pause, Phase == "play" && Players().All(Order.Contains)); Phase = ph; T = t;
            if (ev == "countdown") { Total = Players().Count; Alone = Total < 2; Begin(); } else if (ev == "play") { lightT = 3; Go(); } else if (ev == "results") emit(Event.Over, 0); else if (ev == "wait") Clear();
        }
        protected override void Step(double dt, Vec3d me, bool authority)
        {
            if (Phase == "countdown") { int s = (int)Math.Ceiling(T); if (s != second && s > 0) { second = s; emit(Event.Second, s); } }
            if (Phase != "play" || Done || Watching) return; MyTime += dt;
            if (Held > 0) Held -= dt; else if (Red && Clock - redAt > RedGrace && Speed > MoveSpeed) { Caught++; Held = Penalty; ToStart(); emit(Event.Caught, 0); return; }
            if (me.Z >= FinishZ) return; Done = true; if (authority) Finish(Party.Me, MyTime); else Party.Send(new JObject { ["k"] = "fin" }); emit(Event.Finished, 0);
        }
        /// <summary>Wszedł w trakcie biegu: czeka na następną rundę.</summary>
        public bool Watching { get; private set; }
        // Gospodarz nie ufa zgłoszeniu ani czasowi gościa: głowa musi być za metą, a czas bierze z własnego zegara
        protected override void FromGuest(string k, JObject m, int from) { if (k == "fin" && RaceLogic.PastFinish(Party.Head(from), FinishZ)) Finish(from, Clock - startedAt); }
        protected override JObject State() => new JObject { ["k"] = "st", ["ph"] = Phase, ["t"] = Math.Round(T, 2), ["n"] = Total, ["red"] = Red, ["ln"] = lights, ["order"] = new JArray(Order), ["times"] = new JArray(Order.Select(s => Times[s])) };
        protected override void FromHost(JObject m)
        {
            string was = Phase, ph = Str(m["ph"]); if (ph != "wait" && ph != "countdown" && ph != "play" && ph != "results") return; Phase = ph; T = Num(m["t"], 0, RoundMax); Total = (int)Num(m["n"], 1, 10); Alone = Total < 2;
            if (ph == "countdown" && was != "countdown") { Watching = false; Begin(); } if (ph == "play" && was != "play") { if (was != "countdown") Watching = true; else Go(); }
            var o = Slots(m["order"]); var tm = m["times"] as JArray; Order.Clear(); Times.Clear(); for (int i = 0; i < o.Count; i++) { Order.Add(o[i]); Times[o[i]] = tm != null && i < tm.Count ? Num(tm[i], 0, 9999) : 0; }
            if (ph == "play") Light(m["red"]?.Type == JTokenType.Boolean && (bool)m["red"]); if (ph == "results" && was == "play" && !Watching) emit(Event.Over, 0); if (ph == "wait" && was != "wait") { Watching = false; Clear(); }
        }
    }
}
