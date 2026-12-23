using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core;
using BagaBoo.Core.Net;
using BagaBoo.Core.Rules;
using Godot;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Game
{
    /// <summary>Wspólna część trybów BagaBoo Games: wynik nad wzrokiem, instrukcja przy pierwszej wizycie, duch rekordu i dostęp do graczy z pokoju.</summary>
    public abstract partial class ModeLevel : LevelScript, IParty
    {
        static readonly HashSet<string> seen = new HashSet<string>(); public static bool SkipIntro;
        protected LevelView View; protected bool FirstVisit { get; private set; } protected Hud Hud; Panel intro; float introLeft; Ghost ghost; Node3D ghostBody; string id;
        protected Sounds Audio => Root.Audio; protected PlayerRig Me => Root.Player;

        protected override void Begin(LevelView view)
        {
            View = view; id = view.Layout.Id; Hud = Hud.Create(Root.Player); FirstVisit = seen.Add(id) && !SkipIntro; Build(); if (!FirstVisit) return; introLeft = 12; var (title, lines) = Intro; lines = lines.Select(Say.T).ToArray(); var rows = lines.Select(l => (l.Length + 75) / 76 * .05f + .045f).ToArray(); float h = .24f + rows.Sum(), y = h / 2 - .19f;
            intro = Panel.Create(Root.Mats, this, 1.6f, h, new Color(.05f, .04f, .07f, .94f)); intro.Text(title, 0, h / 2 - .09f, .075f, new Color(1, .5f, .12f)); for (int i = 0; i < lines.Length; i++) { intro.Text(lines[i], 0, y - rows[i] / 2, .036f, Colors.White, HorizontalAlignment.Center, 1.48f); y -= rows[i]; }
        }
        protected abstract (string title, string[] lines) Intro { get; }
        protected abstract void Build(); protected abstract void Tick(float dt);
        public override void Step(float dt)
        {
            if (introLeft > 0) { if (introLeft == 12) intro.PlaceBefore(Me.HeadAt, Me.Forward, 2.1f); introLeft -= dt; if (introLeft <= 0) { intro.QueueFree(); intro = null; } } Hud.Visible = intro == null && Root.Panel == null; Tick(dt);
        }
        public override void End() { Hud.QueueFree(); Me.Frozen = false; Me.Body.Fear = 0; }
        /// <summary>Przeniesienie gracza z krótkim ściemnieniem, żeby nagły skok nie męczył.</summary>
        protected void MoveTo(Vec3d p) { Root.Blink(); Me.MoveTo(p); }
        protected void Haptic(double strength, int ms) => Me.Buzz(2, strength, ms);

        // ---------- duch rekordu ----------
        protected void StartGhost() { ghost = new Ghost(Root.Save, Root.RecordKey(id)); }
        protected void GhostStep(float dt, bool active)
        {
            bool was = ghost.Running; var at = ghost.Tick(dt, Me.Motor.Position, active); if (active && !was && ghost.BestTime is double t) Root.Toast("Ghost: your best run " + GameRoot.Clock(t)); if (at == null) { if (ghostBody != null) ghostBody.Visible = false; return; }
            ghostBody ??= GhostBody(); var p = at.Value.ToGodot(); ghostBody.Visible = p.DistanceTo(Me.HeadAt) > 1.3f; ghostBody.Position = p - Vector3.Up * .35f;
        }
        protected void GhostReset() => ghost.Reset();
        protected void GhostFinish(bool record, double seconds) => ghost.Finish(record, seconds);
        Node3D GhostBody()
        {
            var n = new Node3D { Name = "Ghost" }; AddChild(n); foreach (var (m, y) in new (Mesh, float)[] { (new CylinderMesh { TopRadius = .2f, BottomRadius = .24f, Height = .95f, RadialSegments = 10, Rings = 1, Material = Root.Mats.Ui }, .55f), (new SphereMesh { Radius = .16f, Height = .32f, RadialSegments = 10, Rings = 6, Material = Root.Mats.Ui }, 1.22f) }) { var o = new MeshInstance3D { Mesh = m, Position = Vector3.Up * y, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; n.AddChild(o); o.SetInstanceShaderParameter("color", new Color(.5f, .91f, 1, .38f)); } return n;
        }

        public override void Covered(bool on) { Hud.Visible = !on; if (IsInstanceValid(intro)) intro.Visible = !on; }
        // ---------- gracze z pokoju ----------
        Room Room => Root.Online.Room;
        public bool Solo => !Root.Online.Active; int IParty.Lead => Solo ? 0 : Room.Leader; int IParty.Me => Solo ? 0 : Room.MySlot; protected int MySlot => ((IParty)this).Me;
        public IReadOnlyList<int> Here => Solo ? new[] { 0 } : Room.Players.Values.Where(p => p.Place == Root.Place && p.State != null).Select(p => p.Slot).Append(MySlot).OrderBy(s => s).ToArray();
        public Vec3d? Head(int slot) => slot == MySlot ? Me.HeadAt.ToCore() : Room.Players.TryGetValue(slot, out var p) && p.State != null ? new Vec3d(p.State.Head.X, p.State.Head.Y, p.State.Head.Z) : (Vec3d?)null;
        public void Send(JObject data) => Room.SendLevel(data);
        double IParty.Random() => GD.Randf() * .999999;
    }
}
