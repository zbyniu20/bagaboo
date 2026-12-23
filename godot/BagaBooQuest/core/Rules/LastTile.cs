using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>Last Tile (levels/lasttile.js): 64 płytki nad przepaścią, coraz szybciej spadają. Ostatni stojący wygrywa.</summary>
    public sealed class LastTile : Round
    {
        public enum Event { Started, Warn, Drop, Fell, Over, Cleared }
        public const int Side = 8, Count = Side * Side, Prize = 200, SoloPrize = 150;
        public const double Pitch = 3.2, Wait = 15, SoloWait = 4, MaxRound = 150, Results = 8, FirstFall = 8, Warning = 2, SoloPar = 60, FallY = -2, BalconyY = 6, EdgeZ = 11.4;
        public readonly double[] FallAt = new double[Count]; public readonly char[] Tiles = new string('u', Count).ToCharArray();   // u stoi, w ostrzega, g spadła
        public readonly SortedSet<int> Alive = new SortedSet<int>(); public uint Seed { get; private set; } public double RoundTime { get; private set; } public double Survived { get; private set; } public bool Out { get; private set; }
        readonly Action<Event, int> emit; double netTime;

        public LastTile(IParty party, Action<Event, int> emit) : base(party) { this.emit = emit; Schedule(1); T = Pause; }
        double Pause => Party.Solo ? SoloWait : Wait;
        public int Left => Tiles.Count(t => t != 'g');
        public bool Won => Alive.Contains(Party.Me);
        public int Seconds => (int)(Survived > 0 ? Survived : RoundTime);

        /// <summary>Kolejność spadania z ziarna rundy, odstępy maleją od 2,6 s do 0,8 s; ostatnia płytka nie spada.</summary>
        public void Schedule(uint seed)
        {
            Seed = seed; var r = new Rng(seed); var ix = Enumerable.Range(0, Count).ToArray(); for (int i = Count - 1; i > 0; i--) { int j = (int)Math.Floor(r.Next() * (i + 1)); (ix[i], ix[j]) = (ix[j], ix[i]); }
            double t = FirstFall; for (int k = 0; k < Count; k++) { FallAt[ix[k]] = k == Count - 1 ? double.PositiveInfinity : t; t += Math.Max(0.8, 2.6 - 0.035 * k); }
        }
        void Restore() { for (int i = 0; i < Count; i++) Tiles[i] = 'u'; }
        protected override void Reset() { bool away = Phase != "wait"; Phase = "wait"; T = Pause; Alive.Clear(); Restore(); if (away) emit(Event.Cleared, 0); }
        void Begin() { Out = false; Survived = 0; Restore(); Move(new Vec3d(Spread(7), 1, -1.5 + Spread(7))); emit(Event.Started, 0); }
        void End() { Phase = "results"; T = Results; Finish(); }
        void Finish() { if (Survived == 0) Survived = RoundTime; emit(Event.Over, 0); }

        protected override void Think(double dt)
        {
            T -= dt;
            if (Phase == "wait") { if (T > 0) return; var p = Players(); Alone = p.Count < 2; Alive.Clear(); foreach (int s in p) Alive.Add(s); RoundTime = 0; Schedule(1 + (uint)(Party.Random() * 1e6)); Phase = "play"; T = MaxRound; Begin(); }
            else if (Phase == "play")
            {
                RoundTime += dt; var here = Players(); foreach (int s in Alive.Where(s => s != Party.Me && (!here.Contains(s) || (RoundTime > 2 && Party.Head(s) is Vec3d h && h.Y < FallY + 1))).ToArray()) Alive.Remove(s);   // gospodarz sam widzi, kto spadł albo wyszedł
                if (T <= 0 || (Alone ? !Won : Alive.Count <= 1)) End();
            }
            else if (T <= 0) { Phase = "wait"; T = Pause; Restore(); emit(Event.Cleared, 0); }
        }
        protected override void Step(double dt, Vec3d me, bool authority)
        {
            if (!authority && Phase == "play") RoundTime = netTime + SinceHost; if (Phase != "play") return;
            for (int i = 0; i < Count; i++) { if (Tiles[i] == 'u' && RoundTime >= FallAt[i] - Warning) { Tiles[i] = 'w'; emit(Event.Warn, i); } if (Tiles[i] == 'w' && RoundTime >= FallAt[i]) { Tiles[i] = 'g'; emit(Event.Drop, i); } }
            if (Out || me.Y >= FallY) return; Out = true; Survived = RoundTime; Move(new Vec3d(Spread(6), BalconyY + 0.9, 15.4)); emit(Event.Fell, 0); if (authority) Alive.Remove(Party.Me); else Party.Send(new JObject { ["k"] = "out" });
        }
        protected override void FromGuest(string k, JObject m, int from) { if (k == "out" && Phase == "play") Alive.Remove(from); }
        protected override JObject State() => new JObject { ["k"] = "st", ["ph"] = Phase, ["t"] = Math.Round(T, 2), ["rt"] = Math.Round(RoundTime, 2), ["sd"] = Seed, ["solo"] = Alone, ["al"] = new JArray(Alive) };
        protected override void FromHost(JObject m)
        {
            string was = Phase, ph = Str(m["ph"]); if (ph != "wait" && ph != "play" && ph != "results") return; Phase = ph; T = Num(m["t"], 0, MaxRound); netTime = RoundTime = Num(m["rt"], 0, MaxRound); Alone = m["solo"]?.Type == JTokenType.Boolean && (bool)m["solo"];
            Alive.Clear(); foreach (int s in Slots(m["al"])) Alive.Add(s); uint sd = (uint)Num(m["sd"], 1, 1e6); if (sd != Seed) Schedule(sd);
            if (ph == "play" && was != "play") { if (Won) Begin(); else { Out = true; Restore(); } }   // kto wszedł w trakcie, patrzy do następnej rundy
            if (ph == "results" && was == "play") Finish(); if (ph == "wait" && was != "wait") { Restore(); emit(Event.Cleared, 0); }
        }
    }
}
