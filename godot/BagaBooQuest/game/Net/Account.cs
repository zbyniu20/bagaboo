using System;
using System.Text;
using System.Threading.Tasks;
using BagaBoo.Core.Net;
using Godot;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Game.Net
{
    /// <summary>
    /// Logowanie. Dwie drogi, jak w grze WWW: nick i hasło na istniejącym serwerze kont albo klucz admina wklejony ze schowka i PIN (działa bez serwera).
    /// Nick jest potwierdzony dopiero po sprawdzeniu podpisu na tym urządzeniu. Hasła i PIN-u nie zapisujemy; klucz leży zaszyfrowany PIN-em.
    /// </summary>
    public sealed partial class Account : Node, IIdentity
    {
        const string Server = "https://bagaboo-api.bagaboo-api.workers.dev"; string folder, token; StaffKey key; int tries; long lockedUntil;
        public string Nick { get; private set; } public bool Busy { get; private set; } public string Note { get; private set; } = ""; public Action Changed = () => { }; public Proof.Keys Keys = Proof.Real; public bool HasKey => key != null; static long Now => DateTimeOffset.UtcNow.ToUnixTimeSeconds();

        public static Account Create(Node parent, string folder, string testKey)
        {
            var a = new Account { Name = "Account", folder = folder }; parent.AddChild(a); if (testKey != null) { var g = JObject.Parse(FileAccess.GetFileAsString(testKey)); var pub = JObject.Parse((string)g["exported"])["pub"]; a.Keys = new Proof.Keys { Staff = { ["boyisgamer"] = ((string)pub["x"], (string)pub["y"]) }, Server = Proof.Real.Server }; }
            a.Load(); return a;
        }
        string PathOf(string f) => folder.PathJoin(f);
        JObject ReadFile(string f) { if (!FileAccess.FileExists(PathOf(f))) return null; try { return JObject.Parse(FileAccess.GetFileAsString(PathOf(f))); } catch (JsonException) { return null; } }
        void WriteFile(string f, JObject o) { using var w = FileAccess.Open(PathOf(f), FileAccess.ModeFlags.Write); w?.StoreString(o.ToString(Formatting.None)); }
        void Remove(string f) { if (FileAccess.FileExists(PathOf(f))) DirAccess.RemoveAbsolute(PathOf(f)); }
        void Load()
        {
            var k = ReadFile("staffkey.json"); if (k != null) { key = StaffKey.Import((string)k["key"], Keys); tries = (int?)k["tries"] ?? 0; lockedUntil = (long?)k["until"] ?? 0; }
            var s = ReadFile("session.json"); if (s == null) return; token = (string)s["token"]; if (((long?)s["exp"] ?? 0) <= Now) { token = null; Remove("session.json"); return; } _ = Confirm();
        }
        void Say(string t, bool busy = false) { Note = t; Busy = busy; Changed(); }

        // ---------- serwer kont ----------
        async Task<(long status, JObject data)> Post(string path, JObject body)
        {
            var h = new HttpRequest { Timeout = 10, BodySizeLimit = 65536 }; AddChild(h); var head = token == null ? new[] { "Content-Type: application/json" } : new[] { "Content-Type: application/json", "Authorization: Bearer " + token };
            try { if (h.Request(Server + path, head, HttpClient.Method.Post, body.ToString(Formatting.None)) != Error.Ok) return (0, new JObject()); var r = await ToSignal(h, HttpRequest.SignalName.RequestCompleted); if ((long)r[0] != (long)HttpRequest.Result.Success) return (0, new JObject()); try { return ((long)r[1], JsonConvert.DeserializeObject<JObject>(Encoding.UTF8.GetString((byte[])r[3])) ?? new JObject()); } catch (JsonException) { return ((long)r[1], new JObject()); } } finally { h.QueueFree(); }
        }
        public async void SignIn(string nick, string password)
        {
            if (Busy) return; Say("Signing in...", true); token = null; var (status, d) = await Post("/login", new JObject { ["nick"] = nick, ["password"] = password }); token = (string)d["token"]; if (status is < 200 or > 299 || token == null) { token = null; Say(Text(status, (string)d["error"], (long?)d["retryAfterSec"] ?? 60)); return; }
            long exp = 0; try { exp = (long?)JObject.Parse(Encoding.UTF8.GetString(Proof.UnB64(token.Split('.')[1])))["exp"] ?? 0; } catch (Exception e) when (e is JsonException or FormatException or IndexOutOfRangeException) { } WriteFile("session.json", new JObject { ["token"] = token, ["exp"] = exp }); await Confirm();
        }
        /// <summary>Serwer podpisuje dowód dla nas samych, a my sprawdzamy podpis: dopiero wtedy nick jest nasz.</summary>
        async Task Confirm()
        {
            string nonce = Guid.NewGuid().ToString("N"); var (status, d) = await Post("/vouch", new JObject { ["aud"] = "self", ["nonce"] = nonce }); if (Nick != null) return; string nick = Proof.Verify((string)d["proof"], "self", nonce, Now, Keys); if (nick == null) { if (status == 401) { token = null; Remove("session.json"); } Say(status == 0 ? Text(0, null, 0) : "Sign in again."); return; } Nick = nick; Say("Signed in as " + nick + ".");
        }
        static string Text(long status, string e, long wait) => status == 0 ? "Cannot reach the account server. Check your connection." : e == "bad_credentials" || e == "bad_nick" || e == "bad_password" ? "Wrong nickname or password." : e == "locked" ? "Too many attempts. Try again in " + Math.Max(1, (wait + 59) / 60) + " min." : "Something went wrong. Try again.";

        // ---------- klucz admina ----------
        void KeepKey() => WriteFile("staffkey.json", new JObject { ["key"] = key.Text, ["tries"] = tries, ["until"] = lockedUntil });
        public void Paste(string text) { var k = StaffKey.Import(text, Keys); if (k == null) { Say("This is not the staff key. Export it in the browser game and copy the whole text."); return; } key = k; tries = 0; lockedUntil = 0; KeepKey(); Say("Key of " + k.Nick + " saved. Enter its PIN."); }
        public async void Unlock(string pin)
        {
            if (Busy || key == null) return; if (lockedUntil > Now) { Say(Text(1, "locked", lockedUntil - Now)); return; } Say("Checking the PIN...", true); var k = key; bool ok = await Task.Run(() => k.Unlock(pin)); if (k != key) return;
            if (ok) { tries = 0; lockedUntil = 0; } else if (++tries >= StaffKey.Tries) { tries = 0; lockedUntil = Now + StaffKey.LockSeconds; } KeepKey(); if (!ok) { Say(lockedUntil > Now ? Text(1, "locked", lockedUntil - Now) : "Wrong PIN."); return; } Nick = k.Nick; Say("Signed in as " + Nick + ".");
        }
        /// <summary>Wylogowanie zostawia zaszyfrowany klucz: następnym razem wystarczy PIN.</summary>
        public void SignOut() { Nick = null; token = null; Remove("session.json"); key = null; Load(); Say("Signed out."); }

        public async void Prove(string audience, string nonce, Action<string> done)
        {
            string p; if (key is { Unlocked: true } k) p = await Task.Run(() => k.Sign(audience, nonce, Now)); else { var (_, d) = await Post("/vouch", new JObject { ["aud"] = audience, ["nonce"] = nonce }); p = (string)d["proof"]; } done(p);
        }
    }
}
