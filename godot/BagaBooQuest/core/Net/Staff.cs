using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Org.BouncyCastle.Asn1.X9;
using Org.BouncyCastle.Crypto;
using Org.BouncyCastle.Crypto.Digests;
using Org.BouncyCastle.Crypto.EC;
using Org.BouncyCastle.Crypto.Generators;
using Org.BouncyCastle.Crypto.Modes;
using Org.BouncyCastle.Crypto.Engines;
using Org.BouncyCastle.Crypto.Parameters;
using Org.BouncyCastle.Crypto.Signers;
using Org.BouncyCastle.Math;

namespace BagaBoo.Core.Net
{
    public enum Rank : byte { Player, Admin }
    public enum Tool : byte { None, Kick, Ban, Gooby }

    /// <summary>Kto jest kim. W wersji na Questa ekipa to jedna osoba: BoyIsGamer. Nie ma moderatorów i nikomu nie da się nadać uprawnień. Ranga wynika wyłącznie z nicku potwierdzonego podpisem, nigdy z nicku wpisanego przez gracza.</summary>
    public static class Staff
    {
        public const string Admin = "BoyIsGamer"; public const int Bonus = 10000;
        /// <summary>Napisy nad głową admina, od góry (roleTagsFor w core/config.js).</summary>
        public static readonly (string Text, string Color)[] AdminTags = { ("OWNER", "#ff5a7a"), ("ADMIN", "#ff8a5a"), ("MODERATOR", "#8ab8ff"), ("FURAS", "#ffb8e0") };
        public static (string Text, string Color)[] Tags(Rank r) => r == Rank.Admin ? AdminTags : Array.Empty<(string, string)>();
        public static Rank RankOf(string provenNick) => provenNick != null && Low(provenNick) == Low(Admin) ? Rank.Admin : Rank.Player;
        public static string Low(string s) => (s ?? "").Trim().ToLowerInvariant();
    }

    /// <summary>
    /// Dowód tożsamości „nagłówek.treść.podpis” (core/auth.js, core/staffkey.js): ECDSA P-256, ważny dwie minuty, dla jednego adresata i jednej liczby jednorazowej.
    /// Podpisuje go klucz admina z tego urządzenia albo serwer kont. Kryptografia jest w całości zarządzana, żeby na goglach działała tak samo jak w testach.
    /// </summary>
    public static class Proof
    {
        static readonly X9ECParameters P256 = CustomNamedCurves.GetByName("P-256"); static readonly ECDomainParameters Curve = new ECDomainParameters(P256.Curve, P256.G, P256.N, P256.H);
        static readonly Regex Nick = new Regex("^[A-Za-z0-9_-]{3,16}$"); public static bool ValidNick(string n) => n != null && Nick.IsMatch(n);
        /// <summary>Klucze publiczne z core/config.js (STAFF_KEYS) i core/auth.js (SERVER_KEY). Publiczne: służą tylko do sprawdzania.</summary>
        public sealed class Keys { public Dictionary<string, (string x, string y)> Staff = new Dictionary<string, (string, string)>(); public (string x, string y) Server; }
        public static readonly Keys Real = new Keys { Staff = { ["boyisgamer"] = ("vdU9ODlL8hhtSAMpW8GO3UlDRchLfXvOZHcWlL6ecT4", "sS_wcQ38QNGixqMF81UhTyc0Rv7kV8Uw67GxTZiEWe8") }, Server = ("AGYlRJ1xTyj3QBHSlF9-P3uVBTBEAWKO_l6xAR0wxCE", "rQlXVK8g7NcIhxTMPWsMMr3o83efg_4H-VkT3rw-UlU") };

        public static string B64(byte[] b) => System.Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        public static byte[] UnB64(string s) { s = (s ?? "").Replace('-', '+').Replace('_', '/'); return System.Convert.FromBase64String(s + new string('=', (4 - s.Length % 4) % 4)); }
        static string Pack(JObject o) => B64(Encoding.UTF8.GetBytes(o.ToString(Formatting.None))); static JObject Unpack(string s) => JsonConvert.DeserializeObject<JObject>(Encoding.UTF8.GetString(UnB64(s)), new JsonSerializerSettings { MaxDepth = 8, DateParseHandling = DateParseHandling.None });
        static byte[] Hash(string s) { var d = new Sha256Digest(); var b = Encoding.UTF8.GetBytes(s); d.BlockUpdate(b, 0, b.Length); var r = new byte[32]; d.DoFinal(r, 0); return r; }
        static byte[] Fixed(BigInteger n) { var b = n.ToByteArrayUnsigned(); var r = new byte[32]; Buffer.BlockCopy(b, 0, r, 32 - b.Length, b.Length); return r; }

        /// <summary>Podpis z k wyliczonym z klucza i treści (RFC 6979), więc nie zależy od jakości losowania na urządzeniu.</summary>
        public static string Sign(byte[] secret, string type, string nick, string audience, string nonce, long nowSeconds, int life = 120)
        {
            string s = Pack(new JObject { ["alg"] = "ES256", ["typ"] = type }) + "." + Pack(new JObject { ["typ"] = "join", ["aud"] = audience, ["nonce"] = nonce, ["nick"] = nick, ["exp"] = nowSeconds + life });
            var e = new ECDsaSigner(new HMacDsaKCalculator(new Sha256Digest())); e.Init(true, new ECPrivateKeyParameters(new BigInteger(1, secret), Curve)); var q = e.GenerateSignature(Hash(s)); return s + "." + B64(Fixed(q[0]).Concat(Fixed(q[1])).ToArray());
        }
        public static (string x, string y) PublicOf(byte[] secret) { var p = Curve.G.Multiply(new BigInteger(1, secret)).Normalize(); return (B64(p.AffineXCoord.GetEncoded()), B64(p.AffineYCoord.GetEncoded())); }
        static bool Signed(string text, byte[] sig, (string x, string y) key)
        {
            if (sig.Length != 64 || key.x == null) return false; var point = Curve.Curve.CreatePoint(new BigInteger(1, UnB64(key.x)), new BigInteger(1, UnB64(key.y))); if (!point.IsValid()) return false;
            var e = new ECDsaSigner(); e.Init(false, new ECPublicKeyParameters(point, Curve)); return e.VerifySignature(Hash(text), new BigInteger(1, sig, 0, 32), new BigInteger(1, sig, 32, 32));
        }
        /// <summary>Potwierdzony nick albo null. Dowód z klucza ekipy i dowód serwera mają osobne klucze, więc jeden nie uda drugiego.</summary>
        public static string Verify(string proof, string audience, string nonce, long nowSeconds, Keys keys)
        {
            try
            {
                if (proof == null || proof.Length > 2000 || string.IsNullOrEmpty(nonce)) return null; var p = proof.Split('.'); if (p.Length != 3) return null; JObject head = Unpack(p[0]), c = Unpack(p[1]); string nick = Str(c["nick"]);
                if (Str(c["typ"]) != "join" || Str(c["aud"]) != audience || Str(c["nonce"]) != nonce || !ValidNick(nick) || !(c["exp"] is JValue { Value: long exp }) || exp <= nowSeconds) return null;
                (string, string) key; if (Str(head["typ"]) == "LOCAL") { if (!keys.Staff.TryGetValue(Staff.Low(nick), out key)) return null; } else key = keys.Server; return Signed(p[0] + "." + p[1], UnB64(p[2]), key) ? nick : null;
            }
            catch (Exception e) when (e is FormatException || e is JsonException || e is ArgumentException || e is ArithmeticException || e is InvalidOperationException) { return null; }
        }
        internal static string Str(JToken t) => t?.Type == JTokenType.String ? (string)t : null;
    }

    /// <summary>Klucz ekipy wyeksportowany z gry WWW: prywatna część jest zaszyfrowana PIN-em (PBKDF2 + AES-GCM). Po odblokowaniu żyje tylko w pamięci.</summary>
    public sealed class StaffKey
    {
        public const int Tries = 5, LockSeconds = 300, Rounds = 150000; public string Nick { get; private set; } public string Text { get; private set; } byte[] salt, iv, data, secret; (string x, string y) pub; public bool Unlocked => secret != null;
        public static bool ValidPin(string p) => p != null && p.Length >= 4 && p.Length <= 12 && p.All(c => c >= '0' && c <= '9');
        /// <summary>Null, gdy tekst nie jest kluczem albo klucza nie ma na liście ekipy.</summary>
        public static StaffKey Import(string text, Proof.Keys keys)
        {
            try
            {
                if (text == null || text.Length > 4000) return null; var o = JObject.Parse(text.Trim()); var k = new StaffKey { Nick = Proof.Str(o["nick"])?.Trim(), pub = (Proof.Str(o["pub"]?["x"]), Proof.Str(o["pub"]?["y"])), salt = Proof.UnB64(Proof.Str(o["enc"]?["salt"])), iv = Proof.UnB64(Proof.Str(o["enc"]?["iv"])), data = Proof.UnB64(Proof.Str(o["enc"]?["data"])) };
                if (!Proof.ValidNick(k.Nick) || !keys.Staff.TryGetValue(Staff.Low(k.Nick), out var known) || known != k.pub || k.salt.Length < 8 || k.iv.Length != 12 || k.data.Length < 17) return null;
                k.Text = new JObject { ["nick"] = k.Nick, ["pub"] = new JObject { ["kty"] = "EC", ["crv"] = "P-256", ["x"] = k.pub.x, ["y"] = k.pub.y }, ["enc"] = new JObject { ["salt"] = Proof.B64(k.salt), ["iv"] = Proof.B64(k.iv), ["data"] = Proof.B64(k.data) } }.ToString(Formatting.None); return k;
            }
            catch (Exception e) when (e is JsonException || e is FormatException || e is InvalidOperationException || e is ArgumentException) { return null; }
        }
        static AeadParameters KeyFor(string pin, byte[] salt, byte[] iv) { var g = new Pkcs5S2ParametersGenerator(new Sha256Digest()); g.Init(Encoding.UTF8.GetBytes(pin), salt, Rounds); return new AeadParameters((KeyParameter)g.GenerateDerivedParameters("AES", 256), 128, iv); }
        static byte[] Gcm(bool seal, string pin, byte[] salt, byte[] iv, byte[] d) { var c = new GcmBlockCipher(new AesEngine()); c.Init(seal, KeyFor(pin, salt, iv)); var o = new byte[c.GetOutputSize(d.Length)]; int n = c.ProcessBytes(d, 0, d.Length, o, 0); c.DoFinal(o, n); return o; }
        /// <summary>Trwa około sekundy (150 000 rund), więc gra woła to poza wątkiem rysowania.</summary>
        public bool Unlock(string pin)
        {
            if (!ValidPin(pin)) return false; try { var d = Proof.UnB64((string)JObject.Parse(Encoding.UTF8.GetString(Gcm(false, pin, salt, iv, data)))["d"]); if (d.Length != 32 || Proof.PublicOf(d) != pub) return false; secret = d; return true; } catch (Exception e) when (e is InvalidCipherTextException || e is JsonException || e is FormatException || e is ArgumentException) { return false; }
        }
        public string Sign(string audience, string nonce, long nowSeconds) => secret == null ? null : Proof.Sign(secret, "LOCAL", Nick, audience, nonce, nowSeconds);
        /// <summary>Taki sam plik, jaki eksportuje gra WWW. W grze niepotrzebny: służy testom na jednorazowych kluczach.</summary>
        public static string Seal(string nick, byte[] secret, string pin, byte[] salt, byte[] iv)
        {
            var (x, y) = Proof.PublicOf(secret); var jwk = new JObject { ["kty"] = "EC", ["crv"] = "P-256", ["x"] = x, ["y"] = y, ["d"] = Proof.B64(secret) }; return new JObject { ["nick"] = nick, ["pub"] = new JObject { ["kty"] = "EC", ["crv"] = "P-256", ["x"] = x, ["y"] = y }, ["enc"] = new JObject { ["salt"] = Proof.B64(salt), ["iv"] = Proof.B64(iv), ["data"] = Proof.B64(Gcm(true, pin, salt, iv, Encoding.UTF8.GetBytes(jwk.ToString(Formatting.None)))) } }.ToString(Formatting.None);
        }
    }

    /// <summary>Zeszyt gospodarza: bany z terminem. Zostaje na urządzeniu gospodarza, jak w oryginale.</summary>
    public sealed class HostBook
    {
        public const long Day = 24 * 3600, Week = 7 * Day; public readonly Dictionary<string, long> Bans = new Dictionary<string, long>(); public Action Changed = () => { };
        public void Ban(string name, long until) { Bans[Staff.Low(name)] = until; Changed(); }
        public void Unban(string name) { if (Bans.Remove(Staff.Low(name))) Changed(); }
        /// <summary>Koniec bana w sekundach albo 0. Bany, które minęły, znikają.</summary>
        public long BannedUntil(string name, long now) { foreach (var k in Bans.Where(b => b.Value <= now).Select(b => b.Key).ToArray()) Bans.Remove(k); return Bans.TryGetValue(Staff.Low(name), out var t) ? t : 0; }
        public JObject Write() => new JObject { ["bans"] = JObject.FromObject(Bans) };
        public static HostBook Read(JObject o)
        {
            var b = new HostBook(); if (o?["bans"] is JObject l) foreach (var p in l.Properties().Take(500)) if (p.Value is JValue { Value: long t }) b.Bans[Staff.Low(p.Name)] = t; return b;
        }
    }
}
