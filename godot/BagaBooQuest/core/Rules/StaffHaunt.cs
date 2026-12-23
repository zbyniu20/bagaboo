using System;
using System.Collections.Generic;

namespace BagaBoo.Core.Rules
{
    /// <summary>Staff room psuje się, im dłużej ktoś w nim siedzi (STAFF w core/hauntlogic.js): zdarzenia coraz częściej, na szczycie raz gasną światła.</summary>
    public sealed class StaffHaunt
    {
        public const double Ramp = 240, MinFactor = .4, BlackoutAt = .85, BlackoutLength = 6, AfterBlackout = .4, EyesStart = 7, EyesEnd = 1.6, Step = .35, Drift = 6, MinGap = 1.8, MaxGap = 12, Apart = 1.4, Bound = 5.2;
        public enum Event { Whisper, Flicker, Tv, Writing, Drip, Slam, Steps }
        readonly Func<double> random; double next = 12; int last = -1; bool done; public double Elapsed, Dark = -1; public StaffHaunt(Func<double> random) { this.random = random; }
        public double Dread => Math.Max(0, Math.Min(1, Elapsed / Ramp)); public double Between(double a, double b) => a + random() * (b - a);
        public double Eyes => Dark <= 0 ? EyesStart : Dark >= BlackoutLength ? EyesEnd : EyesStart + (EyesEnd - EyesStart) * (Dark / BlackoutLength);
        /// <summary>Co klatkę. started i ended: światła właśnie zgasły albo wróciły; w ciemności nic innego się nie dzieje.</summary>
        public Event? Tick(double dt, out bool started, out bool ended)
        {
            started = ended = false; if (Dark >= 0) { Dark += dt; if (Dark >= BlackoutLength) { Dark = -1; Elapsed = AfterBlackout * Ramp; ended = true; } return null; } Elapsed += dt; if (!done && Dread >= BlackoutAt) { done = started = true; Dark = 0; return null; }
            next -= dt; if (next > 0) return null; next = Between(14, 26) * (1 - (1 - MinFactor) * Dread); int n = Enum.GetValues(typeof(Event)).Length, k = Math.Min(n - 1, (int)(random() * n)); if (k == last) k = (k + 1 + Math.Min(n - 2, (int)(random() * (n - 1)))) % n; last = k; return (Event)k;
        }
        /// <summary>Cichy krok manekina w stronę gracza; null = nie wolno (za blisko, za daleko od miejsca startu, poza salą, za blisko innego).</summary>
        public static (double x, double z)? Creep((double x, double z) at, (double x, double z) home, (double x, double z) player, IEnumerable<(double x, double z)> others, double step = Step, double near = MinGap, double drift = Drift)
        {
            double d = Gap(at, player); if (!(d >= near + step) || d > MaxGap) return null; (double x, double z) to = (at.x + (player.x - at.x) / d * step, at.z + (player.z - at.z) / d * step); if (Gap(to, home) > drift || Math.Abs(to.x) > Bound || Math.Abs(to.z) > Bound) return null; foreach (var o in others) if (o != at && Gap(to, o) < Apart) return null; return to;
        }
        static double Gap((double x, double z) a, (double x, double z) b) => Math.Sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));
    }
}
