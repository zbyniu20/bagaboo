using System;
using BagaBoo.Core;
using BagaBoo.Core.Rules;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Floor is Lava: lawa, iskry, ruch płyt i platform oraz zwęglone manekiny patrzące na gracza.</summary>
    public sealed partial class LavaLevel : ModeLevel
    {
        LavaRun run; MeshInstance3D lava; Vector3[] home; float[] turn, faced; bool finished;
        protected override (string, string[]) Intro => ("Floor is Lava", new[] { "The floor is lava. Do not touch it, not even with your hands.", "Jump across the stone pillars, ride the moving platforms and swing on the ropes (hold grip).", "Cracked orange platforms sink a moment after you land. Keep moving.", "Green platforms are checkpoints. If you burn, you come back to the last one.", "Every now and then the lava rises. Stay high. Reach the EXIT door at the far end." });

        protected override void Build()
        {
            run = new LavaRun(View.Layout, () => GD.Randf(), On); home = new Vector3[run.Plates.Count]; for (int i = 0; i < home.Length; i++) home[i] = run.Plates[i].Home.ToGodot(); StartGhost();
            var mat = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/lava.gdshader") }; var n = new FastNoiseLite { NoiseType = FastNoiseLite.NoiseTypeEnum.Cellular, CellularReturnType = FastNoiseLite.CellularReturnTypeEnum.Distance2Sub, Frequency = .03f, FractalType = FastNoiseLite.FractalTypeEnum.Fbm, FractalOctaves = 2, DomainWarpEnabled = true, DomainWarpAmplitude = 12, Seed = 9 };
            mat.SetShaderParameter("noise", new NoiseTexture2D { Width = 256, Height = 256, Seamless = true, GenerateMipmaps = true, Noise = n }); lava = new MeshInstance3D { Name = "Lava", Mesh = new PlaneMesh { Size = new Vector2(20, 67), SubdivideWidth = 11, SubdivideDepth = 39, Material = mat }, Position = new Vector3(0, (float)LavaRun.LavaY, -28.5f), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; AddChild(lava);
            Embers(); var l = View.Layout.Movers; turn = new float[l.Count]; faced = new float[l.Count]; for (int i = 0; i < l.Count; i++) { var p = l[i].Pivot; faced[i] = Mathf.Atan2((float)-p.X, 2.6f - (float)p.Z) * .93f; } Me.SetAmbient(new Color(1, .72f, .52f));
        }
        void Embers()
        {
            const int n = 160; var m = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseCustomData = true, Mesh = new QuadMesh { Size = Vector2.One, Material = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/ember.gdshader") } }, InstanceCount = n };
            for (int i = 0; i < n; i++) { m.SetInstanceTransform(i, Transform3D.Identity); m.SetInstanceCustomData(i, new Color(GD.Randf(), GD.Randf(), GD.Randf(), GD.Randf())); } AddChild(new MultiMeshInstance3D { Name = "Embers", Multimesh = m, Position = new Vector3(0, .3f, -28.5f), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, CustomAabb = new Aabb(new Vector3(-10, 0, -34), new Vector3(20, 14, 68)) });
        }
        void On(LavaRun.Event e, int n)
        {
            switch (e)
            {
                case LavaRun.Event.Go: Root.Toast("Go! Do not touch the floor."); Audio.Play("go", Me.HeadAt); break;
                case LavaRun.Event.Rises: Root.Toast("The lava rises!"); Audio.Play("rumble", Me.HeadAt); Haptic(.4, 400); break;
                case LavaRun.Event.Checkpoint: Root.Toast("Checkpoint " + n + "/2"); Audio.Play("coin", Me.HeadAt); break;
                case LavaRun.Event.Burned: Audio.Play("burn", Me.HeadAt); Haptic(.9, 300); MoveTo(run.RespawnAt); Root.Toast(n > 0 ? "Burned! Back to checkpoint " + n : "Burned! Back to the start"); break;
            }
        }
        protected override void Tick(float dt)
        {
            if (finished) return; var p = Me.Motor.Position; double carry = run.Update(dt, p, Me.Motor.HandPosition(0), Me.Motor.HandPosition(1)); if (carry != 0) Me.Motor.Carry(new Vec3d(carry, 0, 0));
            lava.Position = new Vector3(0, (float)run.Level, -28.5f); float beat = 1 + .10f * Mathf.Sin((float)run.Clock * 1.7f) + (run.Rising ? .35f : 0); LevelView.SetGlow(new Color(6.5f, 1.5f, .22f) * beat, (float)run.Level); GhostStep(dt, run.Playing);
            for (int i = 0; i < home.Length; i++) { var q = run.Plates[i]; float o = (float)q.Offset; View.MovePart(q.Part, home[i], i < LavaRun.Sinkers ? new Vector3(q.Shaking ? (GD.Randf() - .5f) * .04f : 0, o, 0) : new Vector3(o, 0, 0), Basis.Identity); }
            for (int i = 0; i < turn.Length; i++) { var c = View.Layout.Movers[i].Pivot.ToGodot(); var to = Me.HeadAt - c; float want = Mathf.Clamp(Mathf.Wrap(Mathf.Atan2(to.X, to.Z), -Mathf.Pi, Mathf.Pi), -1.4f, 1.4f) - faced[i]; turn[i] = Mathf.Lerp(turn[i], want, Mathf.Min(1, dt * .8f)); View.MovePart(100 + i, c, Vector3.Zero, new Basis(Vector3.Up, turn[i])); }
            Hud.Show(GameRoot.Clock(run.RunTime), run.Rising ? "The lava rises! Stay high!" : "Do not touch the floor.", run.Rising ? Red : Amber, "Burns: " + run.Burns + "   Checkpoint " + run.Checkpoint + "/2");
        }
        /// <summary>Drugie drzwi to EXIT na końcu trasy.</summary>
        public override void Door(int index)
        {
            if (index != 1 || finished) return; finished = true; Root.Toast("You crossed the lava!"); Audio.Play("win", Me.HeadAt); Root.Pay("lava", LavaRun.RewardFirst, LavaRun.RewardRepeat, "lava crossing"); GhostFinish(Root.RecordTime("lava", run.RunTime), run.RunTime); if (run.Burns == 0) Root.Unlock("lava_walker"); Root.Persist();
        }
    }
}
