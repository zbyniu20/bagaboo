using System;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Net
{
    public struct NetPose { public float X, Y, Z, Qx, Qy, Qz, Qw; public byte Trigger, Grip; }

    /// <summary>
    /// Poza gracza: 44 bajty, więc 26 osób mieści się w jednym pakiecie sieci. Głowa w metrach, dłonie w milimetrach względem głowy, obroty w 32 bitach.
    /// Odczyt jest zarazem walidacją z core/statelogic.js: liczby skończone i w zakresie, obrót znormalizowany, dłonie blisko głowy; inaczej null.
    /// </summary>
    public sealed class PlayerState
    {
        public const int Size = 44; public const float MaxPosition = 2000, MinScale = .25f, MaxScale = 8;
        public NetPose Head, Left, Right; public byte Voice, Fear; public float Scale = 1; public Tool Tool;

        public void Write(BinaryWriter w) { w.Write(Head.X); w.Write(Head.Y); w.Write(Head.Z); w.Write(Pack(Head)); Hand(w, Left); Hand(w, Right); foreach (var b in new[] { Left.Trigger, Left.Grip, Right.Trigger, Right.Grip, Voice, Fear }) w.Write(b); w.Write((byte)Math.Round(128 + 32 * Math.Log(Math.Max(MinScale, Math.Min(MaxScale, Scale)), 2))); w.Write((byte)Tool); }
        void Hand(BinaryWriter w, in NetPose p) { w.Write(Mm(p.X - Head.X)); w.Write(Mm(p.Y - Head.Y)); w.Write(Mm(p.Z - Head.Z)); w.Write(Pack(p)); }
        static short Mm(float v) => (short)Math.Round(Math.Max(-32000f, Math.Min(32000f, v * 1000)));
        /// <summary>Trzy najmniejsze składowe po 10 bitów i numer największej: dokładność około 0,1 stopnia.</summary>
        static uint Pack(in NetPose p)
        {
            var q = new[] { p.Qx, p.Qy, p.Qz, p.Qw }; int m = 0; for (int i = 1; i < 4; i++) if (Math.Abs(q[i]) > Math.Abs(q[m])) m = i; uint r = (uint)m; float sign = q[m] < 0 ? -1 : 1; for (int i = 0; i < 4; i++) if (i != m) r = r << 10 | (uint)Math.Round((Math.Max(-.7072f, Math.Min(.7072f, q[i] * sign)) / .7072f + 1) * 511); return r;
        }
        static bool Unpack(uint r, ref NetPose p)
        {
            int m = (int)(r >> 30); var q = new double[4]; double sum = 0; for (int i = 3; i >= 0; i--) if (i != m) { q[i] = ((r & 1023) / 511.0 - 1) * .7072; sum += q[i] * q[i]; r >>= 10; } if (sum > 1.01) return false; q[m] = Math.Sqrt(Math.Max(0, 1 - sum)); double l = Math.Sqrt(sum + q[m] * q[m]); p.Qx = (float)(q[0] / l); p.Qy = (float)(q[1] / l); p.Qz = (float)(q[2] / l); p.Qw = (float)(q[3] / l); return true;
        }
        public static PlayerState Read(BinaryReader r)
        {
            var s = new PlayerState(); s.Head.X = r.ReadSingle(); s.Head.Y = r.ReadSingle(); s.Head.Z = r.ReadSingle(); bool ok = Math.Abs(s.Head.X) <= MaxPosition && Math.Abs(s.Head.Y) <= MaxPosition && Math.Abs(s.Head.Z) <= MaxPosition; ok &= Unpack(r.ReadUInt32(), ref s.Head) & Hand(r, s.Head, ref s.Left) & Hand(r, s.Head, ref s.Right);
            s.Left.Trigger = r.ReadByte(); s.Left.Grip = r.ReadByte(); s.Right.Trigger = r.ReadByte(); s.Right.Grip = r.ReadByte(); s.Voice = r.ReadByte(); s.Fear = r.ReadByte(); s.Scale = (float)Math.Max(MinScale, Math.Min(MaxScale, Math.Pow(2, (r.ReadByte() - 128) / 32.0))); s.Tool = (Tool)(r.ReadByte() & 3); return ok ? s : null;
        }
        static bool Hand(BinaryReader r, in NetPose head, ref NetPose p) { p.X = head.X + r.ReadInt16() / 1000f; p.Y = head.Y + r.ReadInt16() / 1000f; p.Z = head.Z + r.ReadInt16() / 1000f; return Unpack(r.ReadUInt32(), ref p); }
        public double Gap(PlayerState o) { double x = Head.X - o.Head.X, y = Head.Y - o.Head.Y, z = Head.Z - o.Head.Z; return Math.Sqrt(x * x + y * y + z * z); }

        static readonly Regex Key = new Regex("^[A-Za-z0-9_]{1,24}$");
        /// <summary>Wygląd gracza (cleanProfile): płaskie wartości proste i krótkie listy krótkich napisów.</summary>
        public static JObject CleanProfile(JToken t)
        {
            if (!(t is JObject p)) return null; var o = new JObject(); int n = 0;
            foreach (var q in p.Properties())
            {
                if (++n > 60) break; if (!Key.IsMatch(q.Name) || q.Name == "__proto__") continue; var v = q.Value;
                if (v.Type == JTokenType.String) o[q.Name] = Cut((string)v, 64); else if (v.Type == JTokenType.Boolean || v.Type == JTokenType.Null) o[q.Name] = v.DeepClone();
                else if (v.Type == JTokenType.Integer || v.Type == JTokenType.Float) { double d; try { d = (double)v; } catch (Exception) { continue; } if (Math.Abs(d) < 1e9) o[q.Name] = v.DeepClone(); }
                else if (v is JArray a) o[q.Name] = new JArray(a.Take(16).Where(x => x.Type == JTokenType.String).Select(x => Cut((string)x, 24)));
            }
            return o;
        }
        public static string Cut(string s, int n) => s == null ? "" : s.Length <= n ? s : s.Substring(0, n);
    }

    /// <summary>Limit częstości wiadomości, które następna i tak nadpisuje (pozy, głos). Zdarzeń nigdy nie gubimy.</summary>
    public sealed class Bucket
    {
        readonly double perSecond, burst; double tokens, at; public Bucket(double perSecond, double burst, double now) { this.perSecond = perSecond; this.burst = tokens = burst; at = now; }
        public bool Take(double now) { tokens = Math.Min(burst, tokens + Math.Max(0, now - at) * perSecond); at = now; if (tokens < 1) return false; tokens--; return true; }
    }
}
