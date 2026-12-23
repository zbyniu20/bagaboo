using BagaBoo.Core;
using BagaBoo.Core.Rules;
using BagaBoo.Core.World;
using System;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>The Maze: pokazuje stan MazeRun (klatka, manekin, bliźniak, zjawa, punkty kontrolne, zapadnia) i oddaje mu pozycję gracza.</summary>
    public sealed partial class MazeLevel : LevelScript
    {
        static Maze next;
        MazeRun run; LevelView view; Doll hunter, twin, phantom; Node3D cageDoor, hatch; MeshInstance3D[][] posts; float hatchOpen, beat, step, shake, lamp = 1; Vector3 cageDoorHome; bool finished;
        static readonly StringName ColorName = "color"; static float Rnd => GD.Randf();

        /// <summary>Nowy układ przy każdej wizycie; wołane przed budową siatek.</summary>
        public static void Prepare(LevelLayout layout, LevelGeometry geometry, uint seed) { next = new Maze(seed); MazeBuild.Apply(layout, geometry, next, next.SolutionPath()); }

        protected override void Begin(LevelView v)
        {
            view = v; run = new MazeRun(next.Seed, Difficulty.For(Root.Save, "maze"), () => GD.Randf() * .999999, On);
            cageDoor = Pivot(100 + MazeBuild.CageDoor, 0); hatch = Pivot(100 + MazeBuild.Hatch, 1); cageDoorHome = cageDoor.Position; hunter = Doll.Create("mannequin", Root.Mats, this); Posts();
            if (run.Difficulty != Difficulty.Normal) Root.Toast("Difficulty: " + run.Difficulty.Name + (run.Difficulty.Checkpoints ? "" : " (no checkpoints)"));
        }
        /// <summary>Podwiesza siatkę ruchomej części pod zawias, żeby obracała się wokół niego.</summary>
        Node3D Pivot(int part, int mover)
        {
            var t = new Node3D { Name = "hinge" + mover, Position = view.Layout.Movers[mover].Pivot.ToGodot() }; AddChild(t); view.Parts[part].Reparent(t); return t;
        }
        void Posts()
        {
            var post = new CylinderMesh { TopRadius = .1f, BottomRadius = .1f, Height = 2.6f, RadialSegments = 8, Rings = 1, Material = Root.Mats.Ui }; var ring = new TorusMesh { InnerRadius = .85f, OuterRadius = .95f, Rings = 24, RingSegments = 6, Material = Root.Mats.Ui }; posts = new MeshInstance3D[run.Checkpoints.Count][];
            for (int i = 0; i < posts.Length; i++) { var at = At(run.Checkpoints[i].x, run.Checkpoints[i].z); posts[i] = new[] { Piece(post, at + Vector3.Up * 1.3f), Piece(ring, at + Vector3.Up * .05f) }; foreach (var r in posts[i]) Tint(r, new Color(.16f, .29f, .19f, .9f)); }
        }
        MeshInstance3D Piece(Mesh m, Vector3 at) { var o = new MeshInstance3D { Mesh = m, Position = at, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; AddChild(o); return o; }
        static void Tint(MeshInstance3D r, Color c) => r.SetInstanceShaderParameter(ColorName, c);

        static Vector3 At(double x, double z) => new Vector3((float)x, 0, (float)z);
        static Vector3 Facing(double yaw) => new Vector3((float)Math.Sin(yaw), 0, (float)Math.Cos(yaw));
        Vector3 Cage => MazeBuild.CageAt.ToGodot() + Vector3.Up * 1.5f;

        public override void Step(float dt)
        {
            var p = Root.Player; var eyes = p.HeadAt; run.Update(dt, p.Motor.Position, p.HeadAt.ToCore(), p.Forward.ToCore()); p.Frozen = run.Frozen;
            if (finished) { hatchOpen = Mathf.Min(1, hatchOpen + dt * .8f); hatch.Rotation = new Vector3(0, 0, hatchOpen * 1.9f); return; }
            if (run.State == MazeRun.Phase.Leaving) { p.Frozen = false; Root.Toast("The mannequin caught you. A new maze awaits...", 4); Root.Travel("maze", Root.Online.Active ? new Newtonsoft.Json.Linq.JObject { ["seed"] = next.Seed } : null); return; }

            float k = (float)run.PhaseTime; bool scene = run.State == MazeRun.Phase.Cutscene; shake = scene && k < 1.6f ? k * .05f : 0;
            cageDoor.Position = cageDoorHome + new Vector3(Rnd - .5f, 0, Rnd - .5f) * shake; if (scene && k >= 1.6f) cageDoor.Rotation = new Vector3(0, Mathf.Min(2.2f, (k - 1.6f) * 9), 0);
            Show(hunter, run.Mannequin, eyes, dt, run.State == MazeRun.Phase.Intro ? Mathf.Sin(k * .7f) * 23 : (float?)null); if (twin != null) Show(twin, run.Twin, eyes, dt, null);
            if (phantom != null) { phantom.Visible = run.Phantom != null; if (run.Phantom is { } f) { var at = At(f.x, f.z); var to = eyes - at; to.Y = 0; phantom.Move(at, to.LengthSquared() > .01f ? to : Vector3.Forward, dt); } }

            // Lampa czołowa gaśnie, gdy znika zjawa, i przerywa, gdy manekin jest blisko
            double near = JsMath.Hypot(p.Motor.Position.X - run.Mannequin.X, p.Motor.Position.Z - run.Mannequin.Z); lamp = run.Blackout > 0 ? 0 : run.State == MazeRun.Phase.Chase && near < 10 && Rnd < .12f ? .15f : 1; p.TorchPower = lamp; p.SetAmbient(run.Blackout > 0 ? new Color(.08f, .08f, .10f) : new Color(.62f, .62f, .68f));
            Heart(dt); Steps(dt);
        }
        void Show(Doll d, MazeRun.Hunter h, Vector3 eyes, float dt, float? look)
        {
            var at = At(h.X, h.Z); var f = Facing(h.Yaw); var to = eyes - at; to.Y = 0; float want = look ?? Mathf.Clamp(-Mathf.RadToDeg(f.SignedAngleTo(to, Vector3.Up)), -75, 75); d.Look = Mathf.Lerp(d.Look, want, Mathf.Min(1, dt * 12)); d.Move(at, f, dt);
        }
        void Heart(float dt)
        {
            float fear = Mathf.Clamp(1 - (float)run.Danger / 22, 0, 1); Root.Player.Body.Fear = Mathf.MoveToward(Root.Player.Body.Fear, fear, dt * 2); if (fear <= .05f) return; beat -= dt; if (beat > 0) return;
            beat = Mathf.Lerp(1.15f, .42f, fear); Root.Audio.Play("heart", Root.Player.HeadAt, .25f + fear * .75f); Root.Player.Buzz(2, fear * .35, 40);
        }
        void Steps(float dt)
        {
            if (run.State != MazeRun.Phase.Chase) return; step -= dt; if (step > 0) return; step = Mathf.Max(.2f, .82f / (float)(MazeRun.SpeedStart + (MazeRun.SpeedMax - MazeRun.SpeedStart) * Math.Min(1, run.PhaseTime / MazeRun.SpeedRamp)));
            Root.Audio.Play("wood", hunter.GlobalPosition, 1, (float)GD.RandRange(.7, .85)); if (twin != null) Root.Audio.Play("wood", twin.GlobalPosition, 1, (float)GD.RandRange(.6, .75));
        }

        void On(MazeRun.Event e)
        {
            var audio = Root.Audio; var me = Root.Player.HeadAt;
            switch (e)
            {
                case MazeRun.Event.Intro: Root.Toast("Find the exit. Something is waiting..."); break;
                case MazeRun.Event.CageShakes: audio.Play("creak", Cage); Root.Toast("Something is breaking free..."); break;
                case MazeRun.Event.LockBreaks: audio.Play("metal", Cage, 1, .7f); hunter.Eyes(true); hunter.Hunting = true; break;
                case MazeRun.Event.Scream: audio.Play("scream", hunter.Face); break;
                case MazeRun.Event.Run: Root.Toast("RUN!", 2); Root.Player.Buzz(2, .7, 200); break;
                case MazeRun.Event.Twin: twin = Doll.Create("mannequin", Root.Mats, this); twin.Eyes(true); twin.Hunting = true; audio.Play("scream", At(run.Twin.X, run.Twin.Z) + Vector3.Up * 1.6f, 1, .8f); Root.Toast("You hear a second one..."); break;
                case MazeRun.Event.Checkpoint: foreach (var r in posts[run.Checkpoint]) Tint(r, new Color(.25f, 1, .5f, .95f)); audio.Play("coin", posts[run.Checkpoint][0].GlobalPosition, .8f, .7f); Root.Toast($"Checkpoint {run.Checkpoint + 1}/{posts.Length} saved"); break;
                case MazeRun.Event.Respawn: Root.Player.Frozen = false; Root.Player.MoveTo(run.RespawnAt); Root.Blink(); if (run.Difficulty.Respawns is int max) Root.Toast($"Respawn {run.RespawnsUsed} of {max}{(run.RespawnsUsed == max ? " (the last one!)" : "")}. It hunts you again!"); else Root.Toast($"Back to checkpoint {run.Checkpoint + 1}. It hunts you again!"); break;
                case MazeRun.Event.PhantomAppears: phantom ??= Ghost(); audio.Play("whisper", At(run.Phantom.Value.x, run.Phantom.Value.z) + Vector3.Up * 1.6f); break;
                case MazeRun.Event.PhantomGone: audio.Play("creak", At(run.Phantom.Value.x, run.Phantom.Value.z) + Vector3.Up * 1.6f, .8f, 1.5f); break;
                case MazeRun.Event.Jumpscare: Root.Scare(); break;
                case MazeRun.Event.Finished: Finish(me); break;
            }
        }
        Doll Ghost() { var d = Doll.Create("mannequin", Root.Mats, this); d.Eyes(true); return d; }
        void Finish(Vector3 me)
        {
            finished = true; hunter.Visible = false; if (twin != null) twin.Visible = false; if (phantom != null) phantom.Visible = false; Root.Player.Body.Fear = 0; Root.Player.TorchPower = 1;
            Root.Audio.Play("win", me); Root.Toast("You escaped!"); Root.Reward("maze", MazeRun.RewardFirst, MazeRun.RewardRepeat, "maze escape", run.RunTime); if (run.Scares == 0) Root.Unlock("maze_runner"); Root.Persist();
            var h = MazeBuild.HatchAt; Root.Audio.Play("creak", h.ToGodot()); Root.Toast("A hatch opened in the floor... or take the EXIT door", 4); Root.AddPortal("silence", new Box(h.X - .8, -.5, h.Z - .8, h.X + .8, 1.4, h.Z + .8), null);
        }
        public override void End() { Root.Player.Frozen = false; Root.Player.TorchPower = 1; Root.Player.Body.Fear = 0; }
    }
}
