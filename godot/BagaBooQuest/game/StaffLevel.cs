using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core.Net;
using BagaBoo.Core.Rules;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Staff room (levels/staff.js): telewizor z listą graczy, komputer admina, manekin do młotków i pokój, który z czasem się psuje. Wchodzi admin i ten, kogo zaprosi.</summary>
    public sealed partial class StaffLevel : LevelScript
    {
        const float W = 7, D = 5.5f, H = 3.6f; static readonly Color Paper = new Color("ffb000"), Weak = new Color("a87820"), Ok = new Color("8fe86a"), Ink = new Color("120a04");
        static readonly string[] Words = { "LEAVE", "HE IS BEHIND YOU", "YOU SHOULD NOT BE HERE", "I WAS THE BOSS", "COUNT THE EXITS", "DON'T TURN AROUND" }; const string Ticker = "  BAGABOO VR  *  made by BoyIsGamer  *  staff only  *  do not look away  *";
        sealed class Man { public Doll Body; public Vector3 At, Home, Face; public float Wait; }
        sealed class Word { public Label3D Sign; public float Age = -1; }
        TerminalScreen tv, pc; string page = "home"; int from; float time, tvWait, ghost, flicker, creak = 6; LevelView view; StaffHaunt haunt; readonly List<Man> men = new List<Man>(); readonly List<Word> words = new List<Word>(); readonly List<(Node3D pupils, Transform3D frame)> portraits = new List<(Node3D, Transform3D)>(); readonly List<(float at, float back)> steps = new List<(float, float)>(); MeshInstance3D eyes, drop; float fall; Vector3 darkWay;
        Node3D sway; Label3D board; Vector2 lean, push; MeshInstance3D goobyMask; float maskLeft; int hits; static readonly Vector3 Dummy = new Vector3(-4.6f, 0, 2.4f); bool Admin => Root.Admin.Allowed;

        protected override void Begin(LevelView v)
        {
            view = v; haunt = new StaffHaunt(Random.Shared.NextDouble); Root.Player.SetAmbient(new Color(.72f, .66f, .60f));
            tv = TerminalScreen.Create(this, 1024, 640, DrawTv, true); tv.Place(this, new Transform3D(Basis.Identity, new Vector3(0, 1.85f, -D + .09f)), 2.4f, 1.5f); pc = TerminalScreen.Create(this, 1024, 640, DrawPc, true); pc.Place(this, new Transform3D(new Basis(Vector3.Up, -Mathf.Pi / 2), new Vector3(W - .525f, 1.12f, -3)), .94f, .59f);
            BuildDummy(); foreach (var (x, z) in new[] { (-5.2f, -4f), (4.4f, -4.3f), (-5.1f, .4f) }) { var m = new Man { Body = Doll.Create("mannequin", Root.Mats, this), At = new Vector3(x, 0, z), Wait = (float)haunt.Between(3, 6) }; m.Home = m.At; m.Face = -m.At.Normalized(); men.Add(m); m.Body.Move(m.At, m.Face, 0); }
            foreach (var (at, yaw) in new[] { (new Vector3(-4.2f, 2, -D + .05f), 0f), (new Vector3(4.2f, 2, -D + .05f), 0f), (new Vector3(-W + .05f, 2, 3.4f), 90f), (new Vector3(W - .05f, 2.2f, 3.8f), -90f) })
            {
                var frame = new Transform3D(new Basis(Vector3.Up, Mathf.DegToRad(yaw)), at); var white = new Toy(); var black = new Toy(); foreach (float s in new[] { -.122f, .122f }) { white.Ball(new Vector3(s, .096f, .04f), .058f, new Color("e8e0c0"), new Vector3(1, .55f, .06f), 12); black.Ball(new Vector3(s, .096f, .046f), .024f, new Color("120000"), new Vector3(1, 1, .06f), 10); } white.Build(Root.Mats, this).Transform = frame; var p = black.Build(Root.Mats, this); p.Transform = frame; portraits.Add((p, frame));
            }
            foreach (var (at, yaw, size) in new[] { (new Vector3(-W + .03f, 1.6f, -.3f), 90f, .13f), (new Vector3(W - .03f, 1.8f, -.5f), -90f, .17f), (new Vector3(-3.8f, 1.2f, -D + .03f), 0f, .15f), (new Vector3(3.6f, 2, D - .03f), 180f, .17f) }) { var l = Panel.Label("", size, new Color(.6f, .03f, .04f)); l.Font = TerminalScreen.Serif; l.Position = at; l.RotationDegrees = new Vector3(0, yaw, 0); l.RenderPriority = 1; l.Visible = false; AddChild(l); words.Add(new Word { Sign = l }); }
            eyes = LevelView.Shine(Root.Mats, this, Vector3.Zero, new Color(3, .25f, .1f), .3f, true); eyes.Visible = false; drop = new Toy().Ball(Vector3.Zero, .035f, new Color("a80000"), null, 8).Build(Root.Mats, this); drop.Visible = false;
        }

        // ---------- EKRANY ----------
        void Back(TerminalScreen s, string title, string right, Action back = null) { s.Fill(0, 0, 1024, 640, Ink); s.Fill(0, 0, 1024, 66, new Color(1, .69f, 0, .12f)); s.Text(title, back == null ? 40 : 150, 34, 42, Paper); if (back != null) s.Key("back", "< BACK", 16, 12, 118, 42, 28, Paper, false, back); s.Text(right, 984, 34, 30, Weak, 2); }
        static void Row(TerminalScreen s, int i, float y, float h) => s.Fill(24, y, 976, h, new Color(1, .69f, 0, i % 2 == 0 ? .08f : .04f));
        void DrawTv(TerminalScreen s)
        {
            if (ghost > 0) { Static(s); return; } var r = Root.Online.Room; bool on = r.Mode != Room.Modes.Solo; Back(s, "BagaBoo Staff TV", DateTime.Now.ToString("HH:mm:ss")); s.Text("In this session: " + (r.Players.Count + 1) + " of " + (Room.MaxGuests + 1), 40, 104, 40, TerminalScreen.Gold); s.Text(on ? "Room " + r.Code + (r.Mode == Room.Modes.Host ? " (you are the host)" : "") : "Playing solo. Host a room to invite people here.", 40, 146, 30, Paper);
            var all = r.Players.Values.ToArray(); const int per = 6; from = Math.Min(from, Math.Max(0, (all.Length - 1) / per * per)); if (on && all.Length == 0) s.Text("Nobody else is in your room yet.", 40, 210, 30, Weak); int i = 0;
            foreach (var p in all.Skip(from).Take(per)) { float y = 176 + i * 58; Row(s, i++, y, 53); bool here = p.Place == "staff"; int n = p.Slot; string name = p.Name; s.Text(name, 40, y + 27, 34, TerminalScreen.Gold); s.Text(here ? "in the staff room" : "elsewhere", 330, y + 27, 28, here ? Ok : Weak); if (Admin && p.Rank != Rank.Admin) { s.Key("inv" + n, "Invite", 610, y + 6, 180, 41, 28, Paper, false, here ? null : () => { r.Act("invite", n, "staff"); Root.Toast("Invited " + name); }); s.Key("out" + n, "Send out", 806, y + 6, 180, 41, 28, TerminalScreen.Blood, false, here ? () => { r.Act("invite", n, "lobby"); Root.Toast(name + " was sent to the lobby"); } : null); } }
            if (all.Length > per) { s.Key("prev", "<", 700, 532, 90, 44, 34, Paper, false, from > 0 ? () => from -= per : null); s.Key("next", ">", 806, 532, 90, 44, 34, Paper, false, from + per < all.Length ? () => from += per : null); s.Text($"{from + 1}-{Math.Min(all.Length, from + per)} of {all.Length}", 680, 554, 28, Weak, 2); }
            s.Fill(0, 592, 1024, 48, new Color("7a0a0a")); float w = TerminalScreen.Mono.GetStringSize(Ticker, HorizontalAlignment.Left, -1, 34).X, x = -(time * 33 % w); for (int k = 0; k < 3; k++) s.Text(Ticker, x + k * w, 616, 34, new Color("ffe0c0"));
        }
        void Static(TerminalScreen s)
        {
            for (int y = 0; y < 20; y++) for (int x = 0; x < 32; x++) { float g = GD.Randf() * .7f; s.Fill(x * 32, y * 32, 32, 32, new Color(g, g, g)); } if (GD.Randf() < .4f) return; Vector2[] Oval(float x, float y, float a, float b) => Enumerable.Range(0, 20).Select(i => new Vector2(x + Mathf.Cos(i * Mathf.Tau / 20) * a, y + Mathf.Sin(i * Mathf.Tau / 20) * b)).ToArray(); s.Shape(new Color(.88f, .84f, .76f, .92f), Oval(512, 320, 192, 272)); foreach (var (x, y, a, b) in new[] { (432f, 256f, 48f, 64f), (592f, 256f, 48f, 64f), (512f, 432f, 72f, 104f) }) s.Shape(new Color(.03f, 0, 0), Oval(x, y, a, b));
        }
        void DrawPc(TerminalScreen s)
        {
            var r = Root.Online.Room; string me = Root.Nick; void Home() { page = "home"; } if (!Admin) { Back(s, "Staff computer", "Guest: " + me); s.Text("ACCESS DENIED", 512, 290, 90, TerminalScreen.Blood, 1); s.Text("Only the admin can use this computer.", 512, 370, 34, Weak, 1); return; }
            if (page == "home")
            {
                Back(s, "Staff computer", "Admin: " + me); s.Text("You are the admin. You can do everything.", 40, 108, 34, TerminalScreen.Gold); s.Key("menu", "BagaBooModMenu", 40, 150, 450, 90, 42, Paper, Root.Admin.Open, () => Root.Admin.Toggle()); s.Key("bans", "Bans", 534, 150, 450, 90, 42, Paper, false, () => { page = "bans"; if (r.Mode == Room.Modes.Guest) r.Act("bans", -1); }); s.Key("ham", "Hammers", 40, 262, 450, 80, 42, TerminalScreen.Blood, false, () => page = "hammers"); bool hide = Root.TagHidden; s.Key("tag", hide ? "Role tag: hidden" : "Role tag: shown", 534, 262, 450, 80, 38, Ok, !hide, () => Root.TagHidden = !hide);
                string[] lines = { "Only you can enter this room. Invite players on the TV.", "Kick hammer: throws a player out of the room, they can come back.", "Ban hammer: the player cannot join this host's rooms for one day.", "Swing the hammer and hit a player on the head or body.", "BagaBooModMenu: hold B for 2 seconds anywhere in the game.", "Role tag: the sign with your roles above your name." }; for (int i = 0; i < lines.Length; i++) s.Text(lines[i], 40, 390 + i * 38, 29, i < 3 ? Paper : Weak);
            }
            else if (page == "bans")
            {
                Back(s, "Bans", "one day", Home); s.Text(r.Mode == Room.Modes.Solo ? "Bans of rooms you host. Press Unban and the player can join right away." : "Bans of this room's host. Press Unban and the player can join right away.", 40, 100, 27, Paper); var bans = r.Bans.OrderByDescending(b => b.Value).Take(8).ToArray(); if (bans.Length == 0) s.Text("No active bans.", 40, 160, 34, Weak);
                for (int i = 0; i < bans.Length; i++) { float y = 130 + i * 60; string name = bans[i].Key; Row(s, i, y, 55); s.Text(name, 40, y + 28, 34, TerminalScreen.Gold); s.Text("until " + DateTimeOffset.FromUnixTimeSeconds(Math.Clamp(bans[i].Value, 0, 1L << 36)).LocalDateTime.ToString("d MMM HH:mm", System.Globalization.CultureInfo.InvariantCulture), 390, y + 28, 28, Paper); s.Key("ub" + i, "Unban", 810, y + 7, 180, 41, 28, Ok, false, () => { r.Act("unban", -1, name); Root.Toast("Unbanned " + name); }); }
            }
            else
            {
                Back(s, "Hammers", null, Home); int i = 0; foreach (var (tool, name, what) in new[] { (Tool.None, "Nothing in hand", ""), (Tool.Kick, "Kick hammer", "Throws a player out, they can come back"), (Tool.Ban, "Ban hammer", "One day ban"), (Tool.Gooby, "Nothing hammer", "Hit a player to give them a Gooby jumpscare") }) { float y = 96 + i * 124; Row(s, i, y, 112); bool worn = Root.Admin.Equipped == tool; s.Text(name, 40, y + 38, 42, worn ? Ok : TerminalScreen.Gold); s.Text(what, 40, y + 82, 28, Paper); s.Key("tool" + i++, worn ? "In your hand" : tool == Tool.None ? "Put away" : "Hold it", 720, y + 28, 264, 56, 32, Ok, worn, worn ? null : () => Root.Admin.Equipped = tool); }
            }
        }
        public override bool Point(Vector3 a, Vector3 dir, bool click, out Vector3 at, out bool over) => tv.Point(a, dir, click, out at, out over) || pc.Point(a, dir, click, out at, out over);
        public override void PointLost() { tv.Leave(); pc.Leave(); }
        public bool Press(string id) => tv.Press(id) || pc.Press(id);

        // ---------- MANEKIN ----------
        void BuildDummy()
        {
            var g = new Node3D { Position = Dummy, RotationDegrees = new Vector3(0, 78.5f, 0) }; AddChild(g); Color cloth = new Color("a8966c"), wood = new Color("6a4a30"), dark = new Color("2a1c14"); new Toy().Tube(new Vector3(0, .06f, 0), .7f, .75f, .12f, dark, default, 28).Target(new Vector3(0, .122f, 0), .66f, 5, new Vector3(-90, 0, 0)).Tube(new Vector3(0, .55f, 0), .05f, .06f, .95f, wood).Tube(new Vector3(1.15f, .8f, .1f), .04f, .04f, 1.6f, wood).Box(new Vector3(1.15f, 1.75f, .1f), new Vector3(1.04f, .54f, .04f), new Color("ff7ad9")).Box(new Vector3(1.15f, 1.75f, .115f), new Vector3(1, .5f, .03f), new Color("16100c")).Build(Root.Mats, g);
            sway = new Node3D { Position = new Vector3(0, .9f, 0) }; g.AddChild(sway); var t = new Toy().Tube(new Vector3(0, .42f, 0), .27f, .22f, .72f, cloth, default, 18).Target(new Vector3(0, .5f, .27f), .2f, 4).Tube(new Vector3(0, .84f, 0), .07f, .09f, .14f, cloth).Ball(new Vector3(0, 1.05f, 0), .19f, new Color("b8a67c"), null, 18).Target(new Vector3(0, 1.05f, .19f), .13f, 3); foreach (float s in new[] { -1f, 1f }) t.Tube(new Vector3(s * .38f, .5f, .02f), .075f, .075f, .5f, cloth, new Vector3(0, 0, s * 14)).Ball(new Vector3(s * .32f, .75f, .02f), .075f, cloth).Ball(new Vector3(s * .44f, .25f, .02f), .075f, cloth); t.Build(Root.Mats, sway);
            goobyMask = new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One * .46f, Material = new StandardMaterial3D { ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded, Transparency = BaseMaterial3D.TransparencyEnum.Alpha, DisableFog = true, AlbedoTexture = GD.Load<Texture2D>("res://textures/gooby.png") } }, Position = new Vector3(0, 1.05f, .24f), Visible = false, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; sway.AddChild(goobyMask); board = Panel.Label("", .052f, TerminalScreen.Gold); board.Position = new Vector3(1.15f, 1.75f, .134f); board.DoubleSided = false; board.RenderPriority = 1; g.AddChild(board); Board("Staff hammers only");
        }
        void Board(string last) => board.Text = "TRAINING DUMMY\nHits: " + hits + "\n" + last;
        public override bool Hammered(Vector3 head, Tool tool)
        {
            var chest = Dummy + Vector3.Up * 1.4f; if (head.DistanceTo(chest) > .75f) return false; hits++; var away = (chest - head).Rotated(Vector3.Up, -Mathf.DegToRad(78.5f)); away.Y = 0; away = away.Normalized() * (tool == Tool.Gooby ? 7 : 5); push += new Vector2(away.Z, -away.X); if (tool == Tool.Gooby) { maskLeft = 1.3f; Root.Toast("GOOBY! Training dummy hit (" + hits + ")"); Root.Gooby(); Board("Last hit: Nothing hammer"); }
            else { string n = tool == Tool.Ban ? "Ban" : "Kick"; Root.Toast("The dummy does not care about the " + n + " hammer. Try the Nothing hammer."); Board("Last hit: " + n + " hammer"); } return true;
        }

        // ---------- STRACH ----------
        public override void Step(float dt)
        {
            time += dt; tvWait -= dt; if (tvWait <= 0) { tvWait = .1f; if (ghost > 0) ghost -= .1f; tv.Refresh(); if ((int)(time * 10) % 10 == 0) pc.Refresh(); } float h = Mathf.Min(dt, .05f); push += (-38 * lean - 3.4f * push) * h; lean = (lean + push * h).Clamp(-Vector2.One * .7f, Vector2.One * .7f); sway.Rotation = new Vector3(lean.X, 0, lean.Y); maskLeft -= dt; goobyMask.Visible = maskLeft > 0;
            Vector3 eye = Root.Player.HeadAt, ahead = Root.Player.Forward; ahead.Y = 0; ahead = ahead.LengthSquared() < .01f ? Vector3.Forward : ahead.Normalized();
            foreach (var (p, f) in portraits) { var to = f.AffineInverse() * eye; float z = Mathf.Max(.3f, to.Z); p.Transform = f.TranslatedLocal(new Vector3(Mathf.Clamp(to.X / z, -1, 1) * .026f, Mathf.Clamp((to.Y - .096f) / z, -1, 1) * .012f, 0)); }
            var hang = Basis.FromEuler(new Vector3(Mathf.Sin(time * .55f + 1) * .04f, 0, Mathf.Sin(time * .8f) * .06f)); for (int i = 0; i < view.Layout.Movers.Count; i++) view.MovePart(100 + i, new Vector3(4.6f, H, 3.4f), Vector3.Zero, hang); creak -= dt; if (creak <= 0) { creak = 9 + GD.Randf() * 9; Root.Audio.Play("creak", new Vector3(4.6f, 2.6f, 3.4f), .35f); }
            for (int i = steps.Count - 1; i >= 0; i--) if (time >= steps[i].at) { Root.Audio.Play("wood", eye - ahead * steps[i].back + Vector3.Down * 1.4f, .8f, .7f); steps.RemoveAt(i); }
            foreach (var w in words) if (w.Age >= 0) { w.Age += dt; float a = w.Age < 1 ? w.Age : Mathf.Clamp((8 - w.Age) / 1.5f, 0, 1); w.Sign.Visible = w.Age < 8; w.Sign.Modulate = new Color(.6f, .03f, .04f, a); if (w.Age > 8) w.Age = -1; }
            if (drop.Visible) { fall += dt * 9; drop.Position += Vector3.Down * fall * dt; if (drop.Position.Y < .05f) { drop.Visible = false; Root.Audio.Play("soft", drop.Position, .7f, 1.6f); } } if (flicker > 0) { flicker -= dt; Light(flicker > 0 && GD.Randf() < .35f ? .35f : 1); }
            var e = haunt.Tick(dt, out bool started, out bool ended); if (started) { Light(.03f); darkWay = ahead; Root.Toast("The lights went out..."); Root.Audio.Play("creep", eye); } if (haunt.Dark >= 0) { eyes.Visible = true; eyes.Position = new Vector3(eye.X, 1.5f + Mathf.Sin((float)haunt.Dark * 1.7f) * .05f, eye.Z) + darkWay * (float)haunt.Eyes; Heart(dt, .3f + .7f * (float)(haunt.Dark / StaffHaunt.BlackoutLength)); Stand(dt); return; } Heart(dt, 0);
            if (ended) { eyes.Visible = false; Light(1); Root.Audio.Play("sting", eye); foreach (var m in men) Creep(m, eye, 1.4, 1.2, 9); Write(0, Words[0]); } if (e != null) Happen(e.Value, eye, ahead);
            foreach (var m in men) { var to = m.At + Vector3.Up - eye; if (Root.Player.Forward.Dot(to.Normalized()) > .42f) { m.Body.Move(m.At, m.Face, dt); continue; } var face = eye - m.At; face.Y = 0; m.Face = m.Face.Slerp(face.Normalized(), Mathf.Min(1, dt * 1.4f)).Normalized(); m.Wait -= dt * (1 + 1.5f * (float)haunt.Dread); if (m.Wait <= 0) { m.Wait = (float)haunt.Between(3, 6); if (Creep(m, eye, StaffHaunt.Step, StaffHaunt.MinGap, StaffHaunt.Drift)) Root.Audio.Play("creak", m.At + Vector3.Up, .12f); } m.Body.Move(m.At, m.Face, dt); }
        }
        void Stand(float dt) { foreach (var m in men) m.Body.Move(m.At, m.Face, dt); }
        bool Creep(Man m, Vector3 eye, double step, double near, double drift) { var n = StaffHaunt.Creep((m.At.X, m.At.Z), (m.Home.X, m.Home.Z), (eye.X, eye.Z), men.Where(o => o != m).Select(o => ((double)o.At.X, (double)o.At.Z)), step, near, drift); if (n == null || view.Layout.Motor.Obstacles.Any(o => o.Box.Min.Y < 1 && o.Box.Max.Y > .1 && n.Value.x > o.Box.Min.X - .25 && n.Value.x < o.Box.Max.X + .25 && n.Value.z > o.Box.Min.Z - .25 && n.Value.z < o.Box.Max.Z + .25)) return false; m.At = new Vector3((float)n.Value.x, 0, (float)n.Value.z); return true; }
        void Light(float k) { RenderingServer.GlobalShaderParameterSet("baga_light", k); Root.Player.SetAmbient(new Color(.72f, .66f, .60f) * Mathf.Max(.06f, k)); }
        void Write(int i, string text) { words[i].Sign.Text = text; words[i].Age = 0; }
        void Happen(StaffHaunt.Event e, Vector3 eye, Vector3 ahead)
        {
            switch (e)
            {
                case StaffHaunt.Event.Whisper: Root.Audio.Play("whisper", eye - ahead * 1.2f); break; case StaffHaunt.Event.Flicker: flicker = 1.3f; Root.Audio.Play("creep", new Vector3(0, H - .4f, 0), .6f, 2); break; case StaffHaunt.Event.Tv: ghost = .3f + GD.Randf() * .3f; Root.Audio.Play("creep", new Vector3(0, 1.8f, -D + .3f), 1, 2.4f); break;
                case StaffHaunt.Event.Writing: { int i = GD.RandRange(0, words.Count - 1); if (words[i].Age < 0) { Write(i, Words[GD.RandRange(0, Words.Length - 1)]); Root.Audio.Play("whisper", eye + ahead * .5f, .7f); } break; }
                case StaffHaunt.Event.Drip: { float a = GD.Randf() * Mathf.Tau, d = 1.5f + GD.Randf() * 2.5f; drop.Position = new Vector3(Mathf.Clamp(eye.X + Mathf.Cos(a) * d, -W + .5f, W - .5f), H - .1f, Mathf.Clamp(eye.Z + Mathf.Sin(a) * d, -D + .5f, D - .5f)); drop.Visible = true; fall = 0; break; }
                case StaffHaunt.Event.Slam: Root.Audio.Play("crash", eye - ahead * 5, .9f, .6f); break; case StaffHaunt.Event.Steps: for (int i = 0; i < 4; i++) steps.Add((time + .4f + i * .55f, 4 - i * .7f)); break;
            }
        }
        /// <summary>Do zdjęć i testów: od razu szczyt napięcia.</summary>
        public void Peak() => haunt.Elapsed = StaffHaunt.Ramp * StaffHaunt.BlackoutAt;
        public override void End() => Light(1);
    }
}
