using BagaBoo.Core;
using BagaBoo.Core.Rules;
using BagaBoo.Core.World;
using UnityEngine;

namespace BagaBoo.Game
{
    /// <summary>The Maze: pokazuje stan MazeRun (klatka, manekin, bliźniak, zjawa, punkty kontrolne, zapadnia) i oddaje mu pozycję gracza.</summary>
    public sealed class MazeLevel : LevelScript
    {
        static Maze next;
        MazeRun run; LevelView view; Doll hunter, twin, phantom; Transform cageDoor, hatch; MeshRenderer[][] posts; MaterialPropertyBlock block; float hatchOpen, beat, step, shake, lamp = 1; Vector3 cageDoorHome; bool finished; Mesh post, ring;
        static readonly int ColorId = Shader.PropertyToID("_Color");

        /// <summary>Nowy układ przy każdej wizycie; wołane przed budową siatek.</summary>
        public static void Prepare(LevelLayout layout, LevelGeometry geometry) { next = new Maze((uint)Random.Range(1, 1000000000)); MazeBuild.Apply(layout, geometry, next, next.SolutionPath()); }

        protected override void Begin(LevelView v)
        {
            view = v; block = new MaterialPropertyBlock(); run = new MazeRun(next.Seed, Difficulty.For(Root.Save, "maze"), () => Random.value * .999999, On);
            cageDoor = Pivot(100 + MazeBuild.CageDoor, 0); hatch = Pivot(100 + MazeBuild.Hatch, 1); cageDoorHome = cageDoor.position; hunter = Doll.Create("Mannequin", Root.Mats, transform); Posts();
            if (run.Difficulty != Difficulty.Normal) Root.Toast("Difficulty: " + run.Difficulty.Name + (run.Difficulty.Checkpoints ? "" : " (no checkpoints)"));
        }
        /// <summary>Podwiesza siatkę ruchomej części pod zawias, żeby obracała się wokół niego.</summary>
        Transform Pivot(int part, int mover)
        {
            var t = new GameObject("hinge " + mover).transform; t.SetParent(transform, false); t.position = view.Layout.Movers[mover].Pivot.ToUnity(); view.Parts[part].transform.SetParent(t, true); return t;
        }
        void Posts()
        {
            post = Tube(.1f, .1f, 2.6f, 8); ring = Torus(.9f, .05f, 24); posts = new MeshRenderer[run.Checkpoints.Count][];
            for (int i = 0; i < posts.Length; i++) { var at = new Vec3d(run.Checkpoints[i].x, 0, run.Checkpoints[i].z).ToUnity(); posts[i] = new[] { Piece(post, at), Piece(ring, at + Vector3.up * .05f) }; foreach (var r in posts[i]) Tint(r, new Color(.16f, .29f, .19f, .9f)); }
        }
        MeshRenderer Piece(Mesh m, Vector3 at) { var o = new GameObject("checkpoint"); o.transform.SetParent(transform, false); o.transform.position = at; o.AddComponent<MeshFilter>().sharedMesh = m; var r = o.AddComponent<MeshRenderer>(); r.sharedMaterial = Root.Mats.Ui; return r; }
        void Tint(Renderer r, Color c) { block.SetColor(ColorId, c); r.SetPropertyBlock(block); }
        static Mesh Tube(float r0, float r1, float h, int n) { var p = new Vector3[n * 2]; var t = new int[n * 6]; for (int i = 0; i < n; i++) { float a = i * 2 * Mathf.PI / n; p[i] = new Vector3(Mathf.Sin(a) * r0, 0, Mathf.Cos(a) * r0); p[i + n] = new Vector3(Mathf.Sin(a) * r1, h, Mathf.Cos(a) * r1); int j = (i + 1) % n, q = i * 6; t[q] = i; t[q + 1] = i + n; t[q + 2] = j; t[q + 3] = j; t[q + 4] = i + n; t[q + 5] = j + n; } var m = new Mesh { vertices = p, uv = new Vector2[p.Length], normals = p, triangles = t }; m.colors = White(p.Length); m.RecalculateBounds(); return m; }
        static Mesh Torus(float r, float w, int n) { var p = new Vector3[n * 2]; var t = new int[n * 6]; for (int i = 0; i < n; i++) { float a = i * 2 * Mathf.PI / n; var d = new Vector3(Mathf.Sin(a), 0, Mathf.Cos(a)); p[i] = d * (r - w); p[i + n] = d * (r + w); int j = (i + 1) % n, q = i * 6; t[q] = i; t[q + 1] = i + n; t[q + 2] = j; t[q + 3] = j; t[q + 4] = i + n; t[q + 5] = j + n; } var m = new Mesh { vertices = p, uv = new Vector2[p.Length], normals = p, triangles = t }; m.colors = White(p.Length); m.RecalculateBounds(); return m; }
        static Color[] White(int n) { var c = new Color[n]; for (int i = 0; i < n; i++) c[i] = Color.white; return c; }

        static Vector3 At(double x, double z) => new Vector3((float)x, 0, -(float)z);
        static Vector3 Facing(double yaw) => new Vector3((float)System.Math.Sin(yaw), 0, -(float)System.Math.Cos(yaw));
        Vector3 Cage => MazeBuild.CageAt.ToUnity() + Vector3.up * 1.5f;

        public override void Step(float dt)
        {
            var p = Root.Player; var eyes = p.Eyes.transform; run.Update(dt, p.Motor.Position, eyes.position.ToCore(), eyes.forward.ToCore()); p.Frozen = run.Frozen;
            if (finished) { hatchOpen = Mathf.Min(1, hatchOpen + dt * .8f); hatch.rotation = Quaternion.Euler(0, 0, hatchOpen * 1.9f * Mathf.Rad2Deg); return; }
            if (run.State == MazeRun.Phase.Leaving) { p.Frozen = false; Root.Toast("The mannequin caught you. A new maze awaits...", 4); Root.Travel("maze"); return; }

            float k = (float)run.PhaseTime; bool scene = run.State == MazeRun.Phase.Cutscene; shake = scene && k < 1.6f ? k * .05f : 0;
            cageDoor.position = cageDoorHome + new Vector3(Random.value - .5f, 0, Random.value - .5f) * shake; if (scene && k >= 1.6f) cageDoor.rotation = Quaternion.Euler(0, -Mathf.Min(2.2f, (k - 1.6f) * 9) * Mathf.Rad2Deg, 0);
            Show(hunter, run.Mannequin, eyes.position, dt, run.State == MazeRun.Phase.Intro ? Mathf.Sin(Time.time * .7f) * 23 : (float?)null); if (twin != null) Show(twin, run.Twin, eyes.position, dt, null);
            if (phantom != null) { phantom.gameObject.SetActive(run.Phantom != null); if (run.Phantom is { } f) { var at = At(f.x, f.z); var to = eyes.position - at; to.y = 0; phantom.Move(at, to.sqrMagnitude > .01f ? to : Vector3.forward, dt); } }

            // Lampa czołowa gaśnie, gdy znika zjawa, i przerywa, gdy manekin jest blisko
            double near = JsMath.Hypot(p.Motor.Position.X - run.Mannequin.X, p.Motor.Position.Z - run.Mannequin.Z); lamp = run.Blackout > 0 ? 0 : run.State == MazeRun.Phase.Chase && near < 10 && Random.value < .12f ? .15f : 1; p.TorchPower = lamp; p.SetAmbient(run.Blackout > 0 ? new Color(.08f, .08f, .10f) : new Color(.62f, .62f, .68f));
            Heart(dt); Steps(dt);
        }
        void Show(Doll d, MazeRun.Hunter h, Vector3 eyes, float dt, float? look)
        {
            var at = At(h.X, h.Z); var f = Facing(h.Yaw); var to = eyes - at; to.y = 0; float want = look ?? Mathf.Clamp(Vector3.SignedAngle(f, to, Vector3.up), -75, 75); d.Look = Mathf.Lerp(d.Look, want, Mathf.Min(1, dt * 12)); d.Move(at, f, dt);
        }
        void Heart(float dt)
        {
            float fear = Mathf.Clamp01(1 - (float)run.Danger / 22); Root.Player.Body.Fear = Mathf.MoveTowards(Root.Player.Body.Fear, fear, dt * 2); if (fear <= .05f) return; beat -= dt; if (beat > 0) return;
            beat = Mathf.Lerp(1.15f, .42f, fear); Root.Audio.Play("heart", Root.Player.Eyes.transform.position, .25f + fear * .75f); Root.Player.Buzz(2, fear * .35, 40);
        }
        void Steps(float dt)
        {
            if (run.State != MazeRun.Phase.Chase) return; step -= dt; if (step > 0) return; step = Mathf.Max(.2f, .82f / (float)(MazeRun.SpeedStart + (MazeRun.SpeedMax - MazeRun.SpeedStart) * System.Math.Min(1, run.PhaseTime / MazeRun.SpeedRamp)));
            Root.Audio.Play("wood", hunter.transform.position, 1, Random.Range(.7f, .85f)); if (twin != null) Root.Audio.Play("wood", twin.transform.position, 1, Random.Range(.6f, .75f));
        }

        void On(MazeRun.Event e)
        {
            var audio = Root.Audio; var me = Root.Player.Eyes.transform.position;
            switch (e)
            {
                case MazeRun.Event.Intro: Root.Toast("Find the exit. Something is waiting..."); break;
                case MazeRun.Event.CageShakes: audio.Play("creak", Cage); Root.Toast("Something is breaking free..."); break;
                case MazeRun.Event.LockBreaks: audio.Play("metal", Cage, 1, .7f); hunter.Eyes(true); hunter.Hunting = true; break;
                case MazeRun.Event.Scream: audio.Play("scream", hunter.Face); break;
                case MazeRun.Event.Run: Root.Toast("RUN!", 2); Root.Player.Buzz(2, .7, 200); break;
                case MazeRun.Event.Twin: twin = Doll.Create("Mannequin", Root.Mats, transform); twin.Eyes(true); twin.Hunting = true; audio.Play("scream", At(run.Twin.X, run.Twin.Z) + Vector3.up * 1.6f, 1, .8f); Root.Toast("You hear a second one..."); break;
                case MazeRun.Event.Checkpoint: foreach (var r in posts[run.Checkpoint]) Tint(r, new Color(.25f, 1, .5f, .95f)); audio.Play("coin", posts[run.Checkpoint][0].transform.position, .8f, .7f); Root.Toast($"Checkpoint {run.Checkpoint + 1}/{posts.Length} saved"); break;
                case MazeRun.Event.Respawn: Root.Player.Frozen = false; Root.Player.Teleport(run.RespawnAt); Root.Blink(); if (run.Difficulty.Respawns is int max) Root.Toast($"Respawn {run.RespawnsUsed} of {max}{(run.RespawnsUsed == max ? " (the last one!)" : "")}. It hunts you again!"); else Root.Toast($"Back to checkpoint {run.Checkpoint + 1}. It hunts you again!"); break;
                case MazeRun.Event.PhantomAppears: phantom ??= Ghost(); audio.Play("whisper", At(run.Phantom.Value.x, run.Phantom.Value.z) + Vector3.up * 1.6f); break;
                case MazeRun.Event.PhantomGone: audio.Play("creak", At(run.Phantom.Value.x, run.Phantom.Value.z) + Vector3.up * 1.6f, .8f, 1.5f); break;
                case MazeRun.Event.Jumpscare: Root.Scare(); break;
                case MazeRun.Event.Finished: Finish(me); break;
            }
        }
        Doll Ghost() { var d = Doll.Create("Mannequin", Root.Mats, transform); d.Eyes(true); return d; }
        void Finish(Vector3 me)
        {
            finished = true; hunter.gameObject.SetActive(false); if (twin != null) twin.gameObject.SetActive(false); if (phantom != null) phantom.gameObject.SetActive(false); Root.Player.Body.Fear = 0; Root.Player.TorchPower = 1;
            Root.Audio.Play("win", me); Root.Toast("You escaped!"); Root.Reward("maze", MazeRun.RewardFirst, MazeRun.RewardRepeat, "maze escape", run.RunTime); if (run.Scares == 0) Root.Unlock("maze_runner"); Root.Persist();
            var h = MazeBuild.HatchAt; Root.Audio.Play("creak", h.ToUnity()); Root.Toast("A hatch opened in the floor... or take the EXIT door", 4); Root.AddPortal("silence", new Box(h.X - .8, -.5, h.Z - .8, h.X + .8, 1.4, h.Z + .8), null);
        }
        void OnDestroy() { Destroy(post); Destroy(ring); if (Root != null && Root.Player != null) { Root.Player.Frozen = false; Root.Player.TorchPower = 1; Root.Player.Body.Fear = 0; } }
    }
}
