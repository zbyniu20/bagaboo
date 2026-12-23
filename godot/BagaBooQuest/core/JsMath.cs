using System;

namespace BagaBoo.Core
{
    /// <summary>Arytmetyka zgodna z JavaScriptem tam, gdzie wpływa na wynik reguł (32-bit, zaokrąglanie, generator).</summary>
    public static class JsMath
    {
        public static bool Fin(double v) => !double.IsNaN(v) && !double.IsInfinity(v);
        public static double Clamp(double v, double a, double b) => Math.Max(a, Math.Min(b, v));
        public static double Hypot(double x, double y) => Math.Sqrt(x * x + y * y);
        public static double Hypot(double x, double y, double z) => Math.Sqrt(x * x + y * y + z * z);
        /// <summary>Math.round z JS: połówki zawsze w górę (C# domyślnie zaokrągla do parzystej).</summary>
        public static double Round(double v) => Math.Floor(v + 0.5);
        public static double WrapAngle(double a) => Math.Atan2(Math.Sin(a), Math.Cos(a));
    }

    /// <summary>mkRng z core/textures.js (mulberry32): to samo ziarno daje ten sam ciąg co w wersji WWW.</summary>
    public sealed class Rng
    {
        uint a;
        public Rng(uint seed) { a = seed; }
        public double Next()
        {
            unchecked
            {
                a += 0x6D2B79F5u;
                uint t = a;
                t = (t ^ (t >> 15)) * (t | 1u);
                t ^= t + (t ^ (t >> 7)) * (t | 61u);
                return (t ^ (t >> 14)) / 4294967296.0;
            }
        }
        /// <summary>(R() * n) | 0</summary>
        public int Int(int n) => (int)(Next() * n);
    }
}
