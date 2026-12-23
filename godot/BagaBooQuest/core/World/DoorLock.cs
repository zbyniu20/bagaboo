using System;
using System.Collections.Generic;

namespace BagaBoo.Core.World
{
    public sealed class Portal
    {
        public string Target;
        public Box Zone;
        public Portal(string target, Box zone) { Target = target; Zone = zone; }
    }

    /// <summary>
    /// Blokada drzwi z main.js: drzwi powrotne i drzwi do 2 m od startu są zamknięte 5 s od PIERWSZEJ klatki po wczytaniu
    /// i dopóki gracz choć raz nie wyjdzie z ich strefy. Pozostałe drzwi działają od razu.
    /// </summary>
    public sealed class DoorLock
    {
        public const double LockSeconds = 5, NearMeters = 2;
        readonly HashSet<string> targets = new HashSet<string>();
        double until = double.NaN;
        bool left;

        public DoorLock(string levelId, string previousLevel, Vec3d spawn, IEnumerable<Portal> portals)
        {
            foreach (var p in portals)
                if ((!string.IsNullOrEmpty(previousLevel) && previousLevel != levelId && p.Target == previousLevel) || p.Zone.DistanceTo(spawn) < NearMeters) targets.Add(p.Target);
        }
        public bool Applies(string target) => targets.Contains(target);

        /// <summary>Co klatkę, przed sprawdzaniem drzwi. Zegar w czasie ładowania stoi, więc odliczanie rusza przy pierwszym wywołaniu.</summary>
        public void Tick(double now, Vec3d player, IEnumerable<Portal> portals)
        {
            if (double.IsNaN(until)) until = now + LockSeconds;
            if (left) return;
            foreach (var p in portals) if (targets.Contains(p.Target) && p.Zone.Contains(player)) return;
            left = true;
        }
        public int SecondsLeft(double now) => now < until ? (int)Math.Ceiling(until - now) : 0;
        public bool Blocks(string target, double now) => targets.Contains(target) && (double.IsNaN(until) || now < until || !left);
        public string Message(double now) => now < until ? "You can use this door in " + SecondsLeft(now) + " s" : "Step away from the door first";
    }
}
