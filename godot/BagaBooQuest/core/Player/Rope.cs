using System;

namespace BagaBoo.Core.Player
{
    /// <summary>Lina wisząca z sufitu. Puszczona buja się i wytraca ruch; trzymana jest wahadłem, na którym wisi gracz.</summary>
    public sealed class Rope
    {
        public const double Reach = 0.8, Damping = 0.35, Pump = 1.2;   // zasięg chwytu jak w oryginale; Pump: ile ruch dłoni rozbujuje linę
        public readonly Vec3d Anchor; public readonly double Length;
        public Vec3d Dir = new Vec3d(0, -1, 0);
        double vx, vz;
        public Rope(Vec3d anchor, double length) { Anchor = anchor; Length = length; }

        /// <summary>Odległość chwytu od zaczepu albo null, gdy dłoń jest za daleko od liny.</summary>
        public double? Hold(Vec3d hand)
        {
            var r = hand - Anchor; double t = Vec3d.Dot(r, Dir); return t > 0.3 && t < Length + 0.15 && Vec3d.Distance(hand, Anchor + Dir * t) < Reach ? Math.Min(t, Length) : (double?)null;
        }
        /// <summary>Swobodne bujanie: poziome wychylenie jako oscylator tłumiony.</summary>
        public void Swing(double dt, double gravity)
        {
            double x = Dir.X, z = Dir.Z, k = gravity / Length; vx -= (k * x + Damping * vx) * dt; vz -= (k * z + Damping * vz) * dt; x += vx * dt; z += vz * dt;
            double h = Math.Sqrt(x * x + z * z); if (h > 0.9) { x *= 0.9 / h; z *= 0.9 / h; h = 0.9; } Dir = new Vec3d(x, -Math.Sqrt(1 - h * h), z);
        }
        /// <summary>Lina idzie za trzymającą dłonią.</summary>
        public void Follow(Vec3d hand, Vec3d velocity) { var r = hand - Anchor; double d = r.Length; if (d < 1e-6) return; Dir = r * (1 / d); vx = velocity.X / d; vz = velocity.Z / d; }
    }
}
