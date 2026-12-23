using System;

namespace BagaBoo.Core.Player
{
    /// <summary>core/bodylogic.js: dopasowanie do wzrostu i pochylenie tułowia.</summary>
    public static class BodyLogic
    {
        public const double Ref = 1.5, MaxLift = 0.3, Stance = 0.35, Belly = 0.34, Gap = 0.04, HyMax = 4;
        public const double UpDead = 0.26, UpGain = 1.1, UpMax = 1.45, DnDead = 0.5, DnGain = 0.7, DnMax = 1.1, RollDead = 0.12, RollGain = 0.6, RollMax = 0.9, TiltRate = 9;

        public static double LiftFor(double standRef) => JsMath.Fin(standRef) && standRef >= 0.5 ? JsMath.Clamp(Ref - standRef, 0, MaxLift) : 0;
        public static double CleanHy(double v) => JsMath.Fin(v) && v >= 0.1 && v <= HyMax ? v : 0;
        public static double TorsoY(double headY, double hy, double scale, double drop)
        {
            double nominal = headY - drop;
            return hy == 0 ? nominal : Math.Max(nominal, headY - hy + (Belly + Gap) * scale);
        }
        public static double TorsoMinY(double headY, double hy, double scale) => hy == 0 ? double.NegativeInfinity : headY - hy + (Belly + Gap) * scale;
        public static (double x, double z) TiltTarget(double pitch, double roll)
        {
            double p = JsMath.Fin(pitch) ? pitch : 0, r = JsMath.Fin(roll) ? roll : 0;
            double x = p > 0 ? Math.Min(Math.Max(p - UpDead, 0) * UpGain, UpMax) : -Math.Min(Math.Max(-p - DnDead, 0) * DnGain, DnMax);
            return (x, Math.Sign(r) * Math.Min(Math.Max(Math.Abs(r) - RollDead, 0) * RollGain, RollMax));
        }
        public static (double x, double z) TiltStep((double x, double z) t, double pitch, double roll, double dt)
        {
            var g = TiltTarget(pitch, roll);
            double k = 1 - Math.Exp(-TiltRate * JsMath.Clamp(JsMath.Fin(dt) ? dt : 0, 0, 0.25));
            return (t.x + (g.x - t.x) * k, t.z + (g.z - t.z) * k);
        }
    }

    /// <summary>core/glidelogic.js: łagodny poślizg wyprostowanego gracza.</summary>
    public static class GlideLogic
    {
        public const double Tau = 0.2, Dt = 1.0 / 90, StopV = 0.05, CrouchDrop = 0.25;
        public static double K(double dt) => Math.Exp(-(JsMath.Fin(dt) && dt > 0 ? dt : Dt) / Tau);
        public static bool IsUpright(double head, double standRef) => JsMath.Fin(head) && JsMath.Fin(standRef) && head > standRef - CrouchDrop;
    }

    /// <summary>core/divelogic.js: rzut na brzuch w locie i tarcie ślizgu.</summary>
    public struct DiveState
    {
        public const double MinSpeed = 1.8, MinAir = 0.12, LowMemory = 0.3, LandWindow = 0.15, Boost = 1.1, Cap = 5.5, MaxDt = 0.05, FrictionLin = 0.8, FrictionConst = 1.3, MaxUp = 0;
        public double Air, LowMem, Vx, Vz, Pend, Pvx, Pvz;
        public bool Was;
        public static DiveState New() => new DiveState { Was = true };

        /// <summary>Zwraca true, gdy zaczyna się ślizg; wtedy (outX, outZ) to jego prędkość początkowa.</summary>
        public bool Step(bool grounded, bool low, double vx, double vz, double dt, out double outX, out double outZ)
        {
            dt = JsMath.Fin(dt) ? Math.Min(Math.Max(dt, 0), MaxDt) : 0;
            if (!JsMath.Fin(vx)) vx = 0;
            if (!JsMath.Fin(vz)) vz = 0;
            outX = outZ = 0;
            double sp = JsMath.Hypot(vx, vz), air = JsMath.Hypot(Vx, Vz);
            if (!grounded)
            {
                Air += dt; Was = false; Pend = 0;
                LowMem = low ? LowMemory : Math.Max(0, LowMem - dt);
                if (sp >= air * 0.5 || sp > MinSpeed) { Vx = vx; Vz = vz; }
                return false;
            }
            if (!Was)
            {
                double best = Math.Max(sp, air);
                bool dived = Air >= MinAir && LowMem > 0 && best >= MinSpeed;
                Was = true; Air = 0; LowMem = 0;
                if (!dived) return false;
                double dx = air >= sp ? Vx : vx, dz = air >= sp ? Vz : vz, dl = JsMath.Hypot(dx, dz);
                if (dl == 0) dl = 1;
                double v = Math.Min(Cap, best * Boost), lx = dx / dl * v, lz = dz / dl * v;
                if (low) { Pend = 0; outX = lx; outZ = lz; return true; }
                Pend = LandWindow; Pvx = lx; Pvz = lz;
                return false;
            }
            if (Pend > 0)
            {
                Pend = Math.Max(0, Pend - dt);
                if (low) { Pend = 0; outX = Pvx; outZ = Pvz; return true; }
            }
            return false;
        }
        public static double SlideSpeed(double sp, double dt)
        {
            double s = JsMath.Fin(sp) ? Math.Max(0, sp) : 0, d = JsMath.Fin(dt) ? Math.Min(Math.Max(dt, 0), MaxDt) : 0;
            return Math.Max(0, s * Math.Exp(-FrictionLin * d) - FrictionConst * d);
        }
        public static double SlideVy(double vy) => JsMath.Fin(vy) ? Math.Min(vy, MaxUp) : 0;
    }

    /// <summary>core/recoverlogic.js: powrót na bezpieczne miejsce po zaklinowaniu.</summary>
    public sealed class Recover
    {
        public const double SaveAfter = 0.5, StuckAfter = 1.0, FarAfter = 2.0, Near = 2.5, Lift = 0.05, Decay = 0.5;
        Vec3d safe;
        bool ok;
        int gen = -1;
        double t, stuck;
        public void Invalidate() { ok = false; stuck = 0; t = 0; }
        public bool Step(int level, Vec3d p, bool unresolved, bool grounded, bool skip, double dt, out Vec3d to)
        {
            to = default;
            if (!JsMath.Fin(p.X) || !JsMath.Fin(p.Y) || !JsMath.Fin(p.Z) || !JsMath.Fin(dt) || dt <= 0) return false;
            if (gen != level) { gen = level; Invalidate(); }
            if (skip) { stuck = 0; return false; }
            if (unresolved)
            {
                stuck += dt;
                if (stuck <= StuckAfter || !ok) return false;
                var target = new Vec3d(safe.X, safe.Y + Lift, safe.Z);
                if (Vec3d.Distance(target, p) > Near && stuck <= FarAfter) return false;
                stuck = 0; to = target;
                return true;
            }
            stuck = Math.Max(0, stuck - dt * Decay); t += dt;
            if (grounded && t > SaveAfter) { t = 0; safe = p; ok = true; }
            return false;
        }
    }
}
