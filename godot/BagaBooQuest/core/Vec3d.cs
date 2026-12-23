using System;

namespace BagaBoo.Core
{
    /// <summary>Wektor podwójnej precyzji: osie jak w Three.js (prawoskrętne, przód = -Z). Na osie Unity zamienia dopiero warstwa silnika.</summary>
    public struct Vec3d
    {
        public double X, Y, Z;
        public Vec3d(double x, double y, double z) { X = x; Y = y; Z = z; }
        public static readonly Vec3d Zero = new Vec3d(0, 0, 0);
        public double LengthSq => X * X + Y * Y + Z * Z;
        public double Length => Math.Sqrt(LengthSq);
        public double HorizontalLength => Math.Sqrt(X * X + Z * Z);
        public static Vec3d operator +(Vec3d a, Vec3d b) => new Vec3d(a.X + b.X, a.Y + b.Y, a.Z + b.Z);
        public static Vec3d operator -(Vec3d a, Vec3d b) => new Vec3d(a.X - b.X, a.Y - b.Y, a.Z - b.Z);
        public static Vec3d operator *(Vec3d a, double k) => new Vec3d(a.X * k, a.Y * k, a.Z * k);
        public static double Distance(Vec3d a, Vec3d b) => (a - b).Length;
        public static double Dot(Vec3d a, Vec3d b) => a.X * b.X + a.Y * b.Y + a.Z * b.Z;
    }

    public struct Quatd
    {
        public double X, Y, Z, W;
        public Quatd(double x, double y, double z, double w) { X = x; Y = y; Z = z; W = w; }
        public static readonly Quatd Identity = new Quatd(0, 0, 0, 1);
        public static Quatd AroundY(double angle) => new Quatd(0, Math.Sin(angle / 2), 0, Math.Cos(angle / 2));
        public static Quatd operator *(Quatd a, Quatd b) => new Quatd(
            a.X * b.W + a.W * b.X + a.Y * b.Z - a.Z * b.Y,
            a.Y * b.W + a.W * b.Y + a.Z * b.X - a.X * b.Z,
            a.Z * b.W + a.W * b.Z + a.X * b.Y - a.Y * b.X,
            a.W * b.W - a.X * b.X - a.Y * b.Y - a.Z * b.Z);
        public Vec3d Rotate(Vec3d v)
        {
            double tx = 2 * (Y * v.Z - Z * v.Y), ty = 2 * (Z * v.X - X * v.Z), tz = 2 * (X * v.Y - Y * v.X);
            return new Vec3d(v.X + W * tx + Y * tz - Z * ty, v.Y + W * ty + Z * tx - X * tz, v.Z + W * tz + X * ty - Y * tx);
        }
    }

    /// <summary>Bryła kolizji gracza wyrównana do osi.</summary>
    public struct Box
    {
        public Vec3d Min, Max;
        public Box(double minX, double minY, double minZ, double maxX, double maxY, double maxZ) { Min = new Vec3d(minX, minY, minZ); Max = new Vec3d(maxX, maxY, maxZ); }
        public Box(Vec3d min, Vec3d max) { Min = min; Max = max; }
        public static Box Centered(double x, double y, double z, double w, double h, double d) => new Box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2);
        public bool Contains(Vec3d p) => p.X >= Min.X && p.X <= Max.X && p.Y >= Min.Y && p.Y <= Max.Y && p.Z >= Min.Z && p.Z <= Max.Z;
        public Vec3d Clamp(Vec3d p) => new Vec3d(JsMath.Clamp(p.X, Min.X, Max.X), JsMath.Clamp(p.Y, Min.Y, Max.Y), JsMath.Clamp(p.Z, Min.Z, Max.Z));
        public double DistanceTo(Vec3d p) => Vec3d.Distance(Clamp(p), p);
    }
}
