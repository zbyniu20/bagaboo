using System;
using System.Linq;
using BagaBoo.Core.Net;
using BagaBoo.Core.Rules;
using BagaBoo.Game.Net;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Panele konta, admina i gracza z pokoju.</summary>
    public sealed partial class GameRoot
    {
        public Account Account { get; private set; } public AdminTools Admin { get; private set; } bool accountPage; string signNick = ""; static readonly Color Soft = new Color(.8f, .78f, .84f), Orange = new Color(1, .5f, .12f);
        void StartAccount()
        {
            Account = Account.Create(this, DevTools.SaveDir ?? ProjectSettings.GlobalizePath("user://"), DevTools.TestKey); Admin = AdminTools.Create(this); var r = Online.Room; r.Identity = Account; r.Keys = Account.Keys; r.Book = HostBook.Read(Save["hostBook"] as Newtonsoft.Json.Linq.JObject); r.Book.Changed = () => { Save["hostBook"] = r.Book.Write(); Persist(); }; r.Gooby = Gooby; Account.Changed = AccountChanged; if (Account.Nick != null) AccountChanged();
        }
        void AccountChanged()
        {
            if (Account.Nick != null && (string)Profile()["name"] != Account.Nick) { Profile()["name"] = Account.Nick; Persist(); } if (Account.Nick != null) Online.Room.LookChanged();
            var g = Profile().Parent.Parent; if (Online.Room.MyRank == Rank.Admin && (bool?)g["staffBonus"] != true) { g["staffBonus"] = true; LevelReward.Add(Save, Staff.Bonus); Persist(); Toast("Staff bonus: +" + Staff.Bonus + " Bagabucks!"); } if (accountPage && Panel != null) AccountPanel(true);
        }
        /// <summary>Napisy OWNER, ADMIN, MODERATOR, FURAS nad głową admina można ukryć.</summary>
        public bool TagHidden { get => (bool?)Profile()["hideTag"] == true; set { Profile()["hideTag"] = value; Persist(); Online.Room.LookChanged(); } }
        void AccountPanel(bool stay = false)
        {
            var p = Open(1.5f, 1.15f, stay); accountPage = true; bool free = !Account.Busy; p.Text("Account", 0, .49f, .075f, Orange); p.Text(Account.Note, 0, .405f, .034f, Soft, HorizontalAlignment.Center, 1.4f);
            if (Account.Nick != null)
            {
                bool admin = Online.Room.MyRank == Rank.Admin; p.Text(Account.Nick + (admin ? ", admin" : ""), 0, .31f, .06f, Colors.White); if (admin)
                {
                    p.Text("Hammer in your right hand", 0, .21f, .036f, Soft); int i = 0; foreach (var (tool, name) in new[] { (Tool.None, "Put away"), (Tool.Kick, "Kick"), (Tool.Ban, "Ban"), (Tool.Gooby, "Nothing") }) p.AddButton(name, -.54f + .36f * i++, .12f, .34f, .11f, () => { Admin.Equipped = tool; AccountPanel(true); }, true, Admin.Equipped == tool);
                    bool hide = TagHidden; p.AddButton(hide ? "Role tag: hidden" : "Role tag: shown", -.37f, -.04f, .68f, .12f, () => { TagHidden = !hide; AccountPanel(true); }, true, !hide); p.AddButton("BagaBooModMenu", .37f, -.04f, .68f, .12f, () => { Close(); if (!Admin.Open) Admin.Toggle(); }); p.AddButton("Go to the Staff room", 0, -.19f, .68f, .12f, () => Travel("staff"), LevelId != "staff"); p.Text("The mod menu also opens when you hold B for 2 seconds.", 0, -.29f, .034f, Soft);
                }
                p.AddButton("Sign out", -.3f, -.45f, .5f, .11f, () => { Account.SignOut(); });
            }
            else
            {
                p.Text("Player account from the browser game", 0, .32f, .036f, Soft); p.AddButton("Nickname: " + (signNick == "" ? "..." : signNick), -.37f, .21f, .7f, .12f, () => Type("Nickname", signNick, 16, false, n => { signNick = n; AccountPanel(); }), free); p.AddButton("Enter password", .37f, .21f, .7f, .12f, () => Type("Password", "", 100, true, w => { AccountPanel(); Account.SignIn(signNick, w); }), free && Proof.ValidNick(signNick));
                p.Text("Staff key (only BoyIsGamer): copy the exported key, paste it here, then enter its PIN.", 0, .06f, .034f, Soft, HorizontalAlignment.Center, 1.3f); p.AddButton("Paste key", -.37f, -.06f, .7f, .12f, () => Account.Paste(DisplayServer.ClipboardGet()), free); p.AddButton("Enter PIN", .37f, -.06f, .7f, .12f, () => Type("PIN", "", 12, true, w => { AccountPanel(); Account.Unlock(w); }), free && Account.HasKey);
                p.Text("Your password and PIN are never saved. You can play without an account.", 0, -.22f, .034f, Soft, HorizontalAlignment.Center, 1.3f);
            }
            p.AddButton("Back", .3f, -.45f, .5f, .11f, () => Friends());
        }
        bool caps, signs;
        /// <summary>Pełna klawiatura do haseł: małe i wielkie litery, cyfry, znaki. Hasło widać jako kropki.</summary>
        void Type(string title, string text, int max, bool secret, Action<string> done, bool stay = false)
        {
            var p = Open(1.75f, .95f, stay); p.Text(title, 0, .39f, .055f, Orange); p.Text((secret ? new string('*', Math.Min(40, text.Length)) : text) + "_", 0, .28f, .07f, Colors.White); void Again(string t) => Type(title, t, max, secret, done, true);
            string[] rows = signs ? new[] { "1234567890", "!@#$%^&*()", "-_=+[]{};:", "'\",.<>/?\\|`~" } : new[] { "1234567890", "qwertyuiop", "asdfghjkl-", "zxcvbnm_" };
            for (int j = 0; j < rows.Length; j++) for (int i = 0; i < rows[j].Length; i++) { string k = rows[j][i].ToString(); if (caps && !signs) k = k.ToUpperInvariant(); p.AddButton(k, -.77f + i * .14f, .13f - j * .13f, .125f, .115f, () => Again(text.Length < max ? text + k : text)); }
            p.AddButton("Shift", .74f, .13f, .22f, .115f, () => { caps = !caps; Again(text); }, !signs, caps); p.AddButton(signs ? "abc" : "#+=", .74f, 0, .22f, .115f, () => { signs = !signs; Again(text); }, true, signs); p.AddButton("Delete", .74f, -.13f, .22f, .115f, () => Again(text.Length > 0 ? text.Substring(0, text.Length - 1) : "")); p.AddButton("Space", .74f, -.26f, .22f, .115f, () => Again(text.Length < max ? text + " " : text), secret); p.AddButton("OK", -.2f, -.40f, .36f, .11f, () => done(text), text.Length > 0); p.AddButton("Cancel", .2f, -.40f, .36f, .11f, () => AccountPanel());
        }
        /// <summary>Przycisk zaproszenia do miejsca, w którym teraz jesteśmy: 3 próby, dopóki gracz nie przyjmie.</summary>
        (string label, bool can) InviteState(RoomPlayer q) { var r = Online.Room; int n = r.InvitesLeft(q.Slot); return q.Place == Place ? ("Here", false) : LevelId == "staff" ? ("Invite", false) : r.Waiting(q.Slot) ? ("Waiting", false) : n == 0 ? ("No invites", false) : (n < Room.InviteLimit ? "Invite (" + n + ")" : "Invite", true); }
        /// <summary>Strona jednego gracza z pokoju: wyciszenie, zgłoszenie, usunięcie przez gospodarza, a dla admina jego narzędzia.</summary>
        void PlayerPage(int slot, bool stay = false)
        {
            var r = Online.Room; if (!r.Players.TryGetValue(slot, out var q)) { Friends(); return; } bool admin = r.MyRank == Rank.Admin; var p = Open(1.2f, admin ? 1.25f : .95f, stay); float y = admin ? .52f : .38f; p.Text(q.Name + (q.IsHost ? ", host" : ""), 0, y, .065f, Orange); y -= .14f; void Do(string a, Newtonsoft.Json.Linq.JToken x) { r.Act(a, slot, x); Friends(); }
            var (label, can) = InviteState(q); p.AddButton(can ? label + " to " + Data.Levels.First(l => l.Id == LevelId).Name : label, 0, y, 1.08f, .12f, () => { r.Call(slot, LevelId, Shared); PlayerPage(slot, true); }, can); y -= .15f;
            p.AddButton(q.Muted ? "Unmute" : "Mute", -.28f, y, .52f, .12f, () => { r.Mute(slot); PlayerPage(slot, true); }, true, q.Muted); p.AddButton("Report", .28f, y, .52f, .12f, () => Reasons(slot)); y -= .15f; if (r.Mode == Room.Modes.Host) { p.AddButton("Remove from this room", 0, y, 1.08f, .12f, () => { r.Kick(slot); Friends(); }); y -= .15f; }
            if (admin && q.Rank != Rank.Admin)
            {
                p.AddButton("Invite to Staff room", -.28f, y, .52f, .12f, () => Do("invite", "staff"), q.Place != "staff"); p.AddButton("Send to lobby", .28f, y, .52f, .12f, () => Do("invite", "lobby"), q.Place != "lobby"); y -= .15f; p.AddButton("Kick", -.37f, y, .34f, .12f, () => Do("kick", null), !q.IsHost); p.AddButton("Ban 1 day", 0, y, .34f, .12f, () => Do("ban", null), !q.IsHost); p.AddButton("Gooby", .37f, y, .34f, .12f, () => Do("gooby", null));
            }
            p.AddButton("Back", 0, admin ? -.54f : -.39f, .4f, .11f, () => Friends());
        }
        // ---------- GOOBY ----------
        MeshInstance3D goobyFace; float goobyLeft; public bool GoobyShown => goobyLeft > 0;
        /// <summary>Nothing hammer: twarz Gooby'ego na 1,4 s. Bez błysków.</summary>
        public void Gooby()
        {
            if (goobyFace == null) { goobyFace = new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One, Material = new StandardMaterial3D { ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded, Transparency = BaseMaterial3D.TransparencyEnum.Alpha, NoDepthTest = true, DisableFog = true, RenderPriority = 60, AlbedoTexture = GD.Load<Texture2D>("res://textures/gooby.png") } }, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; Player.Eyes.AddChild(goobyFace); }
            goobyLeft = 1.4f; Audio.Play("gooby", Player.HeadAt); Player.Buzz(2, 1, 350);
        }
        void ShowGooby(float dt) { if (goobyFace == null) return; goobyLeft -= dt; goobyFace.Visible = goobyLeft > 0; if (goobyLeft <= 0) return; float k = Mathf.Clamp((1.4f - goobyLeft) / .18f, 0, 1), shake = goobyLeft * .02f; goobyFace.Position = new Vector3(Mathf.Sin(goobyLeft * 61) * shake, Mathf.Sin(goobyLeft * 47) * shake, -Mathf.Lerp(1.6f, .62f, k)); }
    }
}
