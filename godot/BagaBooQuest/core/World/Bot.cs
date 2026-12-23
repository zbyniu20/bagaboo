using System;
using System.Collections.Generic;
using BagaBoo.Core.Player;

namespace BagaBoo.Core.World
{
    /// <summary>Ruch potwora po poziomie (stepBot z core/botkit.js): kolizje z pudełkami, wejście na niskie krawędzie, skok w pościgu, obejście przeszkody, gdy utknie, i nasłuchiwanie w patrolu.</summary>
    public sealed class Bot
    {
        const double Gravity = 18, JumpMax = 3.6, R = .4, Tall = 1.2;
        public double X, Y, Z, Vy, Dir, Side, SideT; public bool Ground = true, Listens; double stuck, pause, listen = double.NaN;
        /// <summary>Stoi i nasłuchuje.</summary>
        public bool Listening => pause > 0;
        public Bot(double x, double z) { X = x; Z = z; }
        public void Place(double x, double z) { X = x; Z = z; Y = Vy = Side = SideT = stuck = pause = 0; Ground = true; }
        public Vec3d At => new Vec3d(X, Y, Z);

        public static double Wrap(double a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
        public void Step(double dt, double tx, double tz, double ty, double speed, bool chasing, bool patrol, IReadOnlyList<Obstacle> obstacles, Func<double> random)
        {
            if (Listens && !chasing && patrol)
            {
                if (pause > 0) { pause -= dt; speed = 0; Dir += Math.Sin(pause * 2.4) * dt * .9; }
                else { listen = (double.IsNaN(listen) ? 4 + random() * 6 : listen) - dt; if (listen <= 0) { pause = 1.5 + random() * 2.5; listen = 8 + random() * 9; } }
            }
            else if (pause > 0) pause = 0;
            double dx = tx - X, dz = tz - Z, d = JsMath.Hypot(dx, dz); if (d > .05) { dx /= d; dz /= d; } else dx = dz = 0;
            if (Side != 0) { double sx = -dz * Side, sz = dx * Side; dx = dx * .4 + sx; dz = dz * .4 + sz; SideT -= dt; if (SideT <= 0) Side = 0; }
            if (dx != 0 || dz != 0) Dir += Wrap(Math.Atan2(dx, dz) - Dir) * Math.Min(1, dt * 6);
            double ox = X, oz = Z; X += dx * speed * dt; Z += dz * speed * dt; Vy -= Gravity * dt; Y += Vy * dt; double? top = null; Ground = false;
            for (int i = 0; i < obstacles.Count; i++)
            {
                var a = obstacles[i].Box.Min; var b = obstacles[i].Box.Max; if (X < a.X - R || X > b.X + R || Z < a.Z - R || Z > b.Z + R) continue;
                if (Y + Tall <= a.Y || Y >= b.Y) { if (Vy <= 0 && Y < b.Y + .05 && Y > b.Y - .5 && X > a.X - R * .5 && X < b.X + R * .5 && Z > a.Z - R * .5 && Z < b.Z + R * .5) { Y = b.Y; Vy = 0; Ground = true; } continue; }
                if (b.Y - Y <= .45 && Vy <= 0) { Y = b.Y; Vy = 0; Ground = true; continue; }
                if (Ground || Vy <= 0) top = Math.Max(top ?? 0, b.Y);
                double ex = Math.Min(X - (a.X - R), b.X + R - X), ez = Math.Min(Z - (a.Z - R), b.Z + R - Z); if (ex < ez) X = X < (a.X + b.X) / 2 ? a.X - R : b.X + R; else Z = Z < (a.Z + b.Z) / 2 ? a.Z - R : b.Z + R;
            }
            if (Y <= 0) { Y = 0; Vy = 0; Ground = true; }
            if (Ground && chasing && (top != null || (ty > Y + .8 && d < 3.5))) { double h = Math.Min(JumpMax, Math.Max(.6, (top ?? ty) - Y + .35)); Vy = Math.Sqrt(2 * Gravity * h); Ground = false; }
            if (JsMath.Hypot(X - ox, Z - oz) < speed * dt * .3 && Ground) { stuck += dt; if (stuck > .7) { stuck = 0; Side = random() < .5 ? -1 : 1; SideT = 1; } } else stuck = 0;
        }
    }

    public static class Sight
    {
        /// <summary>Czy odcinek nie przechodzi przez żadną przeszkodę. Niższe niż minTop nie zasłaniają.</summary>
        public static bool Clear(IReadOnlyList<Obstacle> obstacles, Vec3d a, Vec3d b, Obstacle ignore = null, double minTop = double.NegativeInfinity)
        {
            var d = b - a; for (int i = 0; i < obstacles.Count; i++) { var o = obstacles[i]; if (o == ignore || o.Box.Max.Y <= minTop) continue; double t0 = 0, t1 = 1; if (Slab(a.X, d.X, o.Box.Min.X, o.Box.Max.X, ref t0, ref t1) && Slab(a.Y, d.Y, o.Box.Min.Y, o.Box.Max.Y, ref t0, ref t1) && Slab(a.Z, d.Z, o.Box.Min.Z, o.Box.Max.Z, ref t0, ref t1)) return false; } return true;
        }
        static bool Slab(double p, double d, double min, double max, ref double t0, ref double t1)
        {
            if (Math.Abs(d) < 1e-9) return p > min && p < max; double a = (min - p) / d, b = (max - p) / d; if (a > b) (a, b) = (b, a); if (a > t0) t0 = a; if (b < t1) t1 = b; return t0 < t1;
        }
    }
}
