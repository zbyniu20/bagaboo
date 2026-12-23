using System;
using System.Collections.Generic;
using BagaBoo.Core;
using BagaBoo.Core.Net;
using BagaBoo.Core.Player;
using Godot;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Game
{
    /// <summary>
    /// Dodatki tylko dla admina (core/modmenu.js, core/hammer.js): BagaBooModMenu na lewej dłoni po przytrzymaniu B przez 2 s i młotki Kick, Ban, Nothing.
    /// Rangę liczy Room z podpisanego dowodu; bez niej menu nie istnieje, a wszystkie opcje same się wyłączają.
    /// </summary>
    public sealed partial class AdminTools : Node3D
    {
        const float HoldSeconds = 2, SizeRate = .9f, W = 1024, H = 700; static readonly string[] ToolIds = { "none", "kick", "ban", "gooby" };
        GameRoot root; TerminalScreen screen; Node3D pad; float held, cool; bool fired; Hammer hammer; Vector3 tip; bool tipReady; double shownSize;
        public bool Allowed => root.Online.Room.MyRank == Rank.Admin; public bool Open => pad.Visible; public bool SizeOn { get; private set; } public bool Xray { get; private set; } public bool Invisible { get; private set; } PlayerMotor Motor => root.Player.Motor;

        public static AdminTools Create(GameRoot root)
        {
            var t = new AdminTools { Name = "AdminTools", root = root }; root.AddChild(t); t.pad = new Node3D { Visible = false, TopLevel = true }; t.AddChild(t.pad); t.screen = TerminalScreen.Create(t, (int)W, (int)H, t.Draw, true); t.screen.Place(t.pad, Transform3D.Identity, 1.4f * .24f, .957f * .24f); return t;
        }
        // ---------- MENU ----------
        public void Toggle() { pad.Visible = !Open; screen.Refresh(); }
        void Reset() { Motor.Boost = Motor.Fly = Motor.NoClip = SizeOn = Xray = Invisible = false; Motor.Size = 1; pad.Visible = false; }
        void Set(bool on, string text, string off) => root.Toast(on ? text : off + " off", 1.8f);
        void Resize(double to) => Motor.Size = Math.Abs(to - 1) < .03 ? 1 : Math.Max(PlayerState.MinScale, Math.Min(PlayerState.MaxScale, to));
        void Draw(TerminalScreen s)
        {
            s.Fill(0, 0, W, H, new Color("100a05")); s.Frame(6, 6, W - 12, H - 12, TerminalScreen.Dim, 3); s.Text("BagaBooModMenu", 40, 50, 52, TerminalScreen.Gold); s.Text(root.Online.Room.Identity?.Nick ?? "", W - 40, 50, 36, TerminalScreen.Dim, 2); var ok = new Color("6adf5a"); int i = 0;
            void Option(string id, string label, bool on, Action flip) { float x = 40 + i % 2 * 480, y = 100 + i / 2 * 118; i++; s.Key(id, label + ": " + (on ? "ON" : "OFF"), x, y, 450, 98, 44, ok, on, flip); }
            Option("boost", "BOOST x3", Motor.Boost, () => Set(Motor.Boost = !Motor.Boost, "Boost: 3x speed", "BOOST")); Option("fly", "FLY", Motor.Fly, () => Set(Motor.Fly = !Motor.Fly, "Fly: right grip forward, left grip back", "FLY")); Option("noclip", "NO CLIP", Motor.NoClip, () => Set(Motor.NoClip = !Motor.NoClip, "No clip: walk through obstacles", "NO CLIP"));
            Option("size", $"SIZE {Motor.Size:0.00}x", SizeOn, () => Set(SizeOn = !SizeOn, "Size: left trigger smaller, right trigger bigger", "SIZE")); Option("xray", "XRAY", Xray, () => Set(Xray = !Xray, "Xray: players glow green", "XRAY")); Option("invisible", "INVISIBLE", Invisible, () => Set(Invisible = !Invisible, "Invisible: only you know you are here", "INVISIBLE"));
            s.Key("smaller", "SMALLER", 40, 456, 220, 66, 36, ok, false, () => Resize(Motor.Size * .8)); s.Key("bigger", "BIGGER", 270, 456, 220, 66, 36, ok, false, () => Resize(Motor.Size * 1.25)); s.Text("Or set SIZE ON, close the menu:", 520, 472, 27, TerminalScreen.Dim); s.Text("left trigger smaller, right bigger", 520, 504, 27, TerminalScreen.Dim); s.Text("FLY: right grip = forward (where you look), left grip = back", 40, 552, 27, TerminalScreen.Dim);
            s.Key("resetsize", "RESET SIZE", 40, 586, 450, 80, 38, ok, false, () => Motor.Size = 1); s.Key("close", "CLOSE MENU", 520, 586, 450, 80, 38, TerminalScreen.Blood, false, Toggle);
        }
        public bool Press(string id) => screen.Press(id);
        /// <summary>Menu leży na lewej dłoni, więc klika je tylko prawa.</summary>
        public bool Point(int hand, Vector3 from, Vector3 dir, bool click, out Vector3 at, out bool over) { at = default; over = false; return Open && hand == 1 && screen.Point(from, dir, click, out at, out over); }
        public void PointLost() => screen.Leave();

        public void Step(float dt)
        {
            bool b = root.Player.Sample.Right.Secondary; if (!Allowed) { if (Open || Motor.Boost || Motor.Fly || Motor.NoClip || SizeOn || Xray || Invisible || Motor.Size != 1) Reset(); held = 0; fired = false; Hold(Tool.None, dt); root.Online.Room.Hide(false); return; }
            if (b) { held += dt; if (held >= HoldSeconds && !fired) { fired = true; Toggle(); root.Player.Buzz(2, .6, 120); } } else { held = 0; fired = false; } root.Online.Room.Hide(Invisible);
            if (SizeOn && !Open && root.Panel == null) { var s = root.Player.Sample; float d = (s.Right.Trigger > .6f ? 1 : 0) - (s.Left.Trigger > .6f ? 1 : 0); if (d != 0) Motor.Size = Math.Max(PlayerState.MinScale, Math.Min(PlayerState.MaxScale, Motor.Size * Math.Exp(d * SizeRate * dt))); }
            if (Open) { if (shownSize != Motor.Size) { shownSize = Motor.Size; screen.Refresh(); } Follow(); } Hold(Equipped, dt);
        }
        void Follow()
        {
            float size = (float)Motor.Size; Vector3 eye = root.Player.HeadAt, hand = root.Player.Hand(0).Position, to = eye - hand; to.Y = 0; to = to.LengthSquared() < .0025f * size * size ? -root.Player.Forward : to.Normalized(); var at = hand + to * .06f * size + Vector3.Up * .14f * size; var look = eye + Vector3.Down * .1f * size - at; pad.GlobalTransform = new Transform3D(new Basis(Convert.Look(-look, Vector3.Up)).Scaled(Vector3.One * size), at);
        }

        // ---------- MŁOTKI ----------
        JObject Worn { get { if (!(root.Save["game"] is JObject g)) root.Save["game"] = g = new JObject(); if (!(g["equipped"] is JObject e)) g["equipped"] = e = new JObject(); return e; } }
        public Tool Equipped { get => Allowed ? (Tool)Math.Max(0, Array.IndexOf(ToolIds, (string)Worn["tool"])) : Tool.None; set { Worn["tool"] = ToolIds[(int)value]; root.Persist(); } }
        /// <summary>Młotek w prawej dłoni. Liczy się zamach: szybkość główki i trafienie w głowę albo tułów; karę i tak wykonuje gospodarz po sprawdzeniu rangi.</summary>
        void Hold(Tool tool, float dt)
        {
            if (hammer?.Kind != tool && (hammer != null || tool != Tool.None)) { hammer?.QueueFree(); hammer = Hammer.Create(tool, root.Mats, this); tipReady = false; } if (hammer == null || !root.HasPlace) return;
            float size = (float)Motor.Size; hammer.Hold(root.Player.Hand(1), size); var now = hammer.Tip; float speed = tipReady && dt > 0 ? now.DistanceTo(tip) / Mathf.Max(dt, 1 / 120f) / Mathf.Max(1, size) : 0; tip = now; tipReady = true; cool -= dt; if (cool > 0 || speed < (tool == Tool.Ban ? 2.5f : 1.8f) || speed > 60) return;
            if (root.Script?.Hammered(now, tool) == true) { cool = 1.5f; Hit(now); return; }
            foreach (var (slot, name, head, big) in root.Online.Near())
            {
                float r = Mathf.Max(1, size) * Mathf.Max(1, big); if (now.DistanceTo(head) > .45f * r && now.DistanceTo(head + Vector3.Down * .45f * big) > .5f * r) continue; cool = 2; Hit(now); root.Online.Room.Act(tool == Tool.Ban ? "ban" : tool == Tool.Kick ? "kick" : "gooby", slot); root.Toast((tool == Tool.Ban ? "BANNED " : tool == Tool.Kick ? "KICKED " : "GOOBY ") + name); return;
            }
        }
        void Hit(Vector3 at) { root.Audio.Play("crash", at); root.Player.Buzz(1, 1, 150); }
    }

    /// <summary>Młotek: Kick złoty, Ban czarny z czerwienią, Nothing różowy z Goobym na obuchu.</summary>
    public sealed partial class Hammer : Node3D
    {
        public Tool Kind { get; private set; } static readonly Vector3 HeadAt = new Vector3(0, 0, -.44f); public Vector3 Tip => GlobalTransform * HeadAt;
        public static Hammer Create(Tool kind, Materials mats, Node parent)
        {
            if (kind == Tool.None) return null; var h = new Hammer { Kind = kind, TopLevel = true }; parent.AddChild(h); bool ban = kind == Tool.Ban, goo = kind == Tool.Gooby; Color metal = new Color(goo ? "d890c8" : ban ? "26262e" : "c8a030"), trim = new Color(goo ? "ffd0f0" : ban ? "8a1010" : "ffe080"), hot = new Color(goo ? "ff5ad0" : ban ? "ff2010" : "ffd020"); var flat = new Vector3(90, 0, 0); var side = new Vector3(0, 0, 90);
            var t = new Toy().Tube(new Vector3(0, 0, -.2f), .019f, .023f, .4f, new Color("4a2c18"), flat, 10).Box(HeadAt, new Vector3(.28f, .14f, .14f), metal).Tube(new Vector3(0, 0, -.38f), .04f, .03f, .05f, trim, flat).Ball(new Vector3(0, 0, .02f), .03f, metal); foreach (float z in new[] { -.02f, -.08f, -.14f, -.38f }) t.Tube(new Vector3(0, 0, z), .027f, .027f, .012f, trim, flat, 12); foreach (float x in new[] { -1f, 1f }) t.Tube(HeadAt + new Vector3(x * .142f, 0, 0), .066f, .066f, .012f, trim, side, 20).Tube(HeadAt + new Vector3(x * .146f, 0, 0), .05f, .05f, .012f, hot, side, 20); t.Build(mats, h);
            var g = new Toy().Ball(new Vector3(0, 0, .055f), .018f, hot, null, 6); foreach (float x in new[] { -.112f, .112f }) g.Box(HeadAt + new Vector3(x, 0, 0), new Vector3(.016f, .148f, .148f), hot); g.Build(mats, h).SetInstanceShaderParameter("glow", 1.6f);
            string word = goo ? "NOTHING" : ban ? "BAN" : "KICK"; foreach (var (at, turn) in new[] { (new Vector3(0, .0725f, 0), new Vector3(-90, 0, 0)), (new Vector3(0, 0, -.0725f), new Vector3(0, 180, 0)) }) { var l = Panel.Label(word, goo ? .04f : .065f, new Color(goo ? "7a1060" : ban ? "ff4030" : "5a2c08")); l.Position = HeadAt + at; l.RotationDegrees = turn; l.DoubleSided = false; l.RenderPriority = 1; h.AddChild(l); }
            LevelView.Shine(mats, h, HeadAt, new Color(hot.R, hot.G, hot.B, .35f), .26f); return h;
        }
        /// <summary>Trzonek w dłoni, główka przed palcami.</summary>
        public void Hold(in HandPose hand, float size) => GlobalTransform = new Transform3D(new Basis(hand.Rotation).Scaled(Vector3.One * size), hand.Position);
    }
}
