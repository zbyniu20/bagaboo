using System;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Net
{
    public struct NetPose { public float X, Y, Z, Qx, Qy, Qz, Qw; public byte Trigger, Grip; }

    /// <summary>
    /// Poza gracza wysyłana 30 razy na sekundę: 66 bajtów, więc cały pokój mieści się w jednym pakiecie.
    /// Odczyt jest zarazem walidacją z core/statelogic.js: liczby skończone i w zakresie, obrót znormalizowany, dłonie blisko głowy; inaczej null.
    /// </summary>
    public sealed class PlayerState
    {
        public const int Size = 66; public const float MaxPosition = 2000, MaxHandGap = 96;
        public NetPose Head, Left, Right; public byte Voice, Fear;

        public void Write(BinaryWriter w) { Put(w, Head); Put(w, Left); Put(w, Right); foreach (var b in new[] { Left.Trigger, Left.Grip, Right.Trigger, Right.Grip, Voice, Fear }) w.Write(b); }
        static void Put(BinaryWriter w, in NetPose p) { w.Write(p.X); w.Write(p.Y); w.Write(p.Z); foreach (float q in new[] { p.Qx, p.Qy, p.Qz, p.Qw }) w.Write((short)Math.Round(Math.Max(-1f, Math.Min(1f, q)) * 32767)); }
        public static PlayerState Read(BinaryReader r)
        {
            var s = new PlayerState(); bool ok = Get(r, ref s.Head) & Get(r, ref s.Left) & Get(r, ref s.Right); s.Left.Trigger = r.ReadByte(); s.Left.Grip = r.ReadByte(); s.Right.Trigger = r.ReadByte(); s.Right.Grip = r.ReadByte(); s.Voice = r.ReadByte(); s.Fear = r.ReadByte();
            return ok && Near(s.Head, s.Left) && Near(s.Head, s.Right) ? s : null;
        }
        static bool Get(BinaryReader r, ref NetPose p)
        {
            p.X = r.ReadSingle(); p.Y = r.ReadSingle(); p.Z = r.ReadSingle(); double a = r.ReadInt16() / 32767.0, b = r.ReadInt16() / 32767.0, c = r.ReadInt16() / 32767.0, d = r.ReadInt16() / 32767.0, l = Math.Sqrt(a * a + b * b + c * c + d * d);
            if (!(Math.Abs(p.X) <= MaxPosition && Math.Abs(p.Y) <= MaxPosition && Math.Abs(p.Z) <= MaxPosition) || l < .5 || l > 1.5) return false; p.Qx = (float)(a / l); p.Qy = (float)(b / l); p.Qz = (float)(c / l); p.Qw = (float)(d / l); return true;
        }
        static bool Near(in NetPose a, in NetPose b) { double x = a.X - b.X, y = a.Y - b.Y, z = a.Z - b.Z; return x * x + y * y + z * z <= MaxHandGap * MaxHandGap; }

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
