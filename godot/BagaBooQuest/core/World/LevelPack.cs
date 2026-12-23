using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;

namespace BagaBoo.Core.World
{
    /// <summary>Rozpakowuje siatki zapisane przez tools/quest3/levels/pack.mjs ("BGZ1") do formatu BGL2.</summary>
    public static class LevelPack
    {
        public static byte[] Unpack(byte[] z)
        {
            if (z.Length < 8 || z[0] != 'B' || z[1] != 'G' || z[2] != 'Z' || z[3] != '1') return z;
            var d = new byte[BitConverter.ToInt32(z, 4)]; var s = new List<byte[]>();
            using (var r = new BinaryReader(new BufferedStream(new DeflateStream(new MemoryStream(z, 8, z.Length - 8), CompressionMode.Decompress), 65536))) for (int i = 0; i < 18; i++) { int n = r.ReadInt32(); var b = r.ReadBytes(n); if (b.Length != n) throw new InvalidDataException("Ucięty plik poziomu"); s.Add(b); }
            var h = s[0]; var at = new int[17]; int o = 8; Buffer.BlockCopy(h, 0, d, 0, 8);
            void Words(int to, int count, int step, int k) { byte[] lo = s[k], hi = s[k + 1]; int q = at[k], p = 0; for (int i = 0; i < count; i++, to += step, q++) { p = (p + lo[q] + (hi[q] << 8)) & 65535; d[to] = (byte)p; d[to + 1] = (byte)(p >> 8); } at[k] = at[k + 1] = q; }
            for (int i = 0, n = BitConverter.ToInt32(h, 4); i < n; i++)
            {
                int q = 8 + i * 36, nv = BitConverter.ToInt32(h, q + 28), ni = BitConverter.ToInt32(h, q + 32); Buffer.BlockCopy(h, q, d, o, 36); o += 36;
                for (int k = 0; k < 6; k += 2) Words(o + k, nv, 14, k + 1); for (int k = 6; k < 14; k++) { var c = s[k + 1]; int e = at[k + 1]; byte p = 0; for (int v = 0, to = o + k; v < nv; v++, to += 14) { p += c[e++]; d[to] = p; } at[k + 1] = e; }
                o += nv * 14; Words(o, ni, 2, 15); o += ni * 2;
            }
            Buffer.BlockCopy(s[17], 0, d, o, s[17].Length); if (o + s[17].Length != d.Length) throw new InvalidDataException("Zła długość pliku poziomu"); return d;
        }
    }
}
