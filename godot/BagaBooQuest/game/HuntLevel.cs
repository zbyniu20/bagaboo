using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core;
using BagaBoo.Core.Rules;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Hospital, Cemetery, Catacombs, Nursery i Fur Den: pokazuje przebieg Hunt. Teksty jak w levels/*.js oryginału.</summary>
    public sealed partial class HuntLevel : ModeLevel
    {
        sealed class Style
        {
            public string Model, Title, Items, Item, Go, Caught, Back, Wakes, Escaped, Label, Idle, Seen; public float Size = 1, Range = 14; public Color Glow, Tone = new Color(.66f, .66f, .70f), Lamp = Colors.Black; public string[] Intro;
        }
        static readonly Dictionary<string, Style> Styles = new Dictionary<string, Style>
        {
            ["hospital"] = new Style { Model = "patient", Size = 1.1f, Range = 12, Title = "The Hospital", Items = "Keycards", Item = "Keycard {0}/{1}", Go = "Find 3 keycards. Keep the light on them!", Caught = "A patient touched you...", Back = "Back to checkpoint. The patients return to their rooms.", Wakes = "Another patient wakes up behind you...", Escaped = "You escaped the hospital!", Label = "escaping the hospital", Idle = "Light them up!", Seen = "THEY ARE MOVING! Shine your light!", Glow = new Color(.30f, .80f, 1),
                Intro = new[] { "Patients in this hospital freeze when your flashlight shines on them.", "Look away and they creep closer. Walk backwards if you must, but keep the beam on them!", "Find 3 keycards in the side rooms. The red gate at the end opens when you have all of them.", "A touch from a patient and you are caught. Each keycard saves a checkpoint (not on Nightmare).", "Careful: every keycard makes them faster, and the first two wake another patient behind you. In the dark they lunge when close.", "You can hear them scraping when they move. Silence means they are watched." } },
            ["cemetery"] = new Style { Model = "gravedigger", Size = 1.15f, Title = "The Cemetery", Items = "Relics", Item = "Relic {0}/{1}", Go = "Collect 5 relics. Hide from the lantern!", Caught = "The gravedigger caught you...", Back = "Back at the last relic. The gravedigger lost you.", Wakes = "Another gravedigger wakes up...", Escaped = "You escaped the cemetery!", Label = "escaping the cemetery", Idle = "Stay quiet. Follow the green glow.", Seen = "HE SEES YOU! Break the line of sight!", Glow = new Color(.25f, 1, .48f), Lamp = new Color(3.4f, 1.7f, .55f),
                Intro = new[] { "A gravedigger walks the aisles with a lantern. Watch the glow: it shows where he is.", "He sees only in front of him, up to 16 m, and not through walls, hedges or crypts. After losing sight he can still smell you for a few seconds.", "Running is loud: he hears you from 9 m. Walk to stay quiet, hide in crypts when he comes.", "Collect 5 green relics. The gate at the back opens when you have all of them. But each relic makes the gravediggers faster, and after the third another one wakes up.", "Each relic saves a checkpoint (not on Nightmare)." } },
            ["catacombs"] = new Style { Model = "warden", Size = 1.22f, Range = 16, Title = "The Catacombs", Items = "Keys", Item = "Skull key {0}/{1}. It screamed!", Go = "Find 4 skull keys. Do not run!", Caught = "The Warden found you...", Back = "Back at the last key. The Warden lost you.", Wakes = "Another Warden wakes up...", Escaped = "You escaped the catacombs!", Label = "escaping the catacombs", Idle = "Walk. Mind the bones. Listen.", Seen = "HE SEES YOU! Break the line of sight!", Glow = new Color(1, .36f, .12f), Lamp = new Color(1.3f, .10f, .03f), Tone = new Color(.60f, .58f, .58f),
                Intro = new[] { "The Warden carries no light. Watch for two red eyes in the dark.", "He hears running (10 m), cracking bones on the floor (22 m) and every skull you take, and he smells you for a few seconds after losing sight.", "Walk around the bone piles and stay quiet. Sneak past, never sprint.", "Take 4 screaming skull keys from the dead ends. The gate by the EXIT opens.", "Red eyes in the walls are only illusions. Each key saves a checkpoint, but also makes the Warden faster, and after the third key another one wakes up." } },
            ["nursery"] = new Style { Model = "doll", Size = .95f, Range = 18, Title = "The Nursery", Items = "Teddies", Item = "Teddy {0}/{1}. It hummed over the music box!", Go = "Keep the music playing. Find 4 teddies!", Caught = "The doll caught you...", Back = "Back at the last teddy. The doll fell asleep again.", Wakes = "Another doll is in the house...", Escaped = "You escaped the nursery!", Label = "escaping the nursery", Idle = "The music plays. She sleeps.", Seen = "SHE IS COMING! Wind up the music box!", Glow = new Color(1, .62f, .32f),
                Intro = new[] { "You carry a music box. While it plays, the Doll stands frozen. Watch the bar on your HUD.", "Below 30% she starts creeping. When the music stops she runs and she knows where you are.", "Wind it up at the golden keys on pedestals. Each key then rests for a while, so keep moving.", "Take 4 teddy bears from the dead ends. Each one hums and eats part of the music.", "The gate by the EXIT opens with all 4. Each teddy saves a checkpoint (not on Nightmare).", "Careful: the music is shorter and stations rest longer. After the second teddy another doll joins the house." } },
            ["furas"] = new Style { Model = "furas", Size = 1.12f, Range = 14, Title = "The Fur Den", Items = "Fish", Item = "Golden fish {0}/{1}", Go = "Collect 4 golden fish. Listen for the purring!", Caught = "FURAS caught you...", Back = "Back at the last fish. FURAS lost your scent.", Wakes = "Another FURAS wakes up...", Escaped = "You escaped the Fur Den!", Label = "escaping the Fur Den", Idle = "Listen for the purring. Break his line of sight.", Seen = "FURAS SEES YOU! Break the line of sight!", Glow = new Color(1, .78f, .28f), Lamp = new Color(.10f, .9f, .22f),
                Intro = new[] { "FURAS lives here: a huge, matted creature with a fluffy tail and a mouth full of teeth.", "You hear him purr before you see him: the louder, the closer. Green eyes glow in the dark (some are only illusions).", "He sees up to 18 m ahead, not through cardboard walls, hears running from 10 m and smells you for a few seconds after losing sight.", "When he crouches and his tail quivers, he POUNCES. The direction is locked at the end: sidestep at the last moment.", "Collect 4 golden fish. The gate at the back opens when you have them all. But every fish makes him faster, more FURASES wake up, and with the last fish he goes into a RAGE." } },
            ["krampus"] = new Style { Model = "krampus", Size = 1.24f, Range = 14, Title = "Krampus' Workshop", Items = "Gifts", Item = "Gift {0}/{1}. Bells rang through the workshop!", Go = "Find 5 gifts. Listen for the bells!", Caught = "Krampus caught you...", Back = "Back at the last gift. Krampus lost you.", Wakes = "A second Krampus wakes up...", Escaped = "You saved Christmas... for now!", Label = "escaping the workshop", Idle = "Listen for the bells.", Seen = "HE IS COMING! Break away!", Glow = new Color(1, .69f, .25f), Lamp = new Color(.9f, .09f, .03f), Tone = new Color(.74f, .68f, .62f),
                Intro = new[] { "Santa's workshop froze over. Find 5 broken gifts hidden around the hall.", "Krampus wears bells: you can hear him coming. When the bells go silent, he is standing still and listening.", "He hears running, your voice and a gift being lifted. Walk, crouch behind crates and shelves.", "With all 5 gifts the gate at the east end opens. Reach the EXIT." } },
        };
        sealed class Thing { public (int part, Vector3 pivot)[] Parts; public Vector3 At; public MeshInstance3D Shine; public Color Color; }
        sealed class Eye { public MeshInstance3D Node; public float Phase; }

        Style style; Hunt run; readonly List<Doll> dolls = new List<Doll>(); readonly List<float> steps = new List<float>(); Thing[] items, stations = Array.Empty<Thing>(); readonly List<Eye> eyes = new List<Eye>(); MeshInstance3D gate; readonly List<float> bells = new List<float>(); float time, purr, note; int noteAt; bool finished;
        protected override (string, string[]) Intro => (style.Title, style.Intro);

        protected override void Build()
        {
            var l = View.Layout; style = Styles[l.Id]; var df = Difficulty.For(Root.Save, l.Id); run = Hunt.Create(l, df, () => GD.Randf() * .999999, On, FirstVisit ? Hunt.IntroTime : 3); run.Ears = Root.Visit.Factor(v => v.Hear); StartGhost(); Me.SetAmbient(style.Tone * (Root.Visit.Mutator == null ? 1 : (float)Root.Visit.Mutator.Hemi));
            items = run.Items.Select(i => Find(i, style.Glow)).ToArray(); if (run is Nursery) stations = Nursery.Stations.Select(s => Find(s, new Color(1, .74f, .25f))).ToArray(); foreach (var m in run.Mobs) Add(m);
            var gb = l.Gates[1].Box; var own = items.Concat(stations).Select(t => t.At).Concat(run.Mobs.Select(m => m.Bot.At.ToGodot())).Append(new Vector3((float)(gb.Min.X + gb.Max.X) / 2, 1, (float)(gb.Min.Z + gb.Max.Z) / 2)).ToArray(); View.DropHalos(Root.Mats, h => h.Z > 90 || own.Any(o => new Vector2(o.X - h.X, o.Z - h.Z).Length() < 1.7f));
            var g = l.Gates[1].Box; gate = LevelView.Shine(Root.Mats, this, new Vector3((float)(g.Min.X + g.Max.X) / 2, 2.4f, (float)g.Max.Z + .5f), new Color(1, .12f, .08f), 1.1f); if (df != Difficulty.Normal) Root.Toast("Difficulty: " + df.Name + (df.Checkpoints ? "" : " (no checkpoints, more monsters)")); if (l.Id == "catacombs" || l.Id == "furas") FalseEyes(l.Id == "furas");
        }
        /// <summary>Części modelu przedmiotu, które leżą przy jego punkcie na mapie.</summary>
        Thing Find((double x, double z) at, Color c)
        {
            var m = View.Layout.Movers; var parts = Enumerable.Range(0, m.Count).Where(i => JsMath.Hypot(m[i].Pivot.X - at.x, m[i].Pivot.Z - at.z) < .7).Select(i => (100 + i, m[i].Pivot.ToGodot())).ToArray(); var mid = parts.Aggregate(Vector3.Zero, (s, p) => s + p.Item2) / parts.Length; return new Thing { Parts = parts, At = mid, Color = c, Shine = LevelView.Shine(Root.Mats, this, mid, c, .85f) };
        }
        void Add(Hunt.Mob m)
        {
            var d = Doll.Create(style.Model, Root.Mats, this); d.Size = style.Size; d.Eyes(!(run is Nursery)); if (d.Lamp != null) LevelView.Shine(Root.Mats, d.Lamp, new Vector3(0, -.25f, 0), new Color(1, .62f, .25f), .9f); dolls.Add(d); steps.Add(0); bells.Add(0);
        }
        /// <summary>Oczy w ścianach: ułuda, która znika, gdy gracz podejdzie.</summary>
        void FalseEyes(bool green)
        {
            var b = View.Layout.Motor.Bounds; var solid = View.Layout.Motor.Obstacles; var r = new Random(41); for (int tries = 0; tries < 400 && eyes.Count < 14; tries++)
            {
                double x = b.Min.X + r.NextDouble() * (b.Max.X - b.Min.X), z = b.Min.Z + r.NextDouble() * (b.Max.Z - b.Min.Z), y = 1.4 + r.NextDouble() * .6; if (solid.Any(o => o.Box.DistanceTo(new Vec3d(x, y, z)) < .12) || !solid.Any(o => o.Box.Max.Y > 2 && o.Box.Min.Y < 1 && o.Box.DistanceTo(new Vec3d(x, y, z)) < .3)) continue;
                eyes.Add(new Eye { Node = LevelView.Shine(Root.Mats, this, new Vector3((float)x, (float)y, (float)z), green ? new Color(.15f, 1.6f, .35f) : new Color(1.8f, .12f, .05f), .17f, true), Phase = (float)r.NextDouble() * 6 });
            }
        }

        protected override void Tick(float dt)
        {
            if (finished) return; time += dt; var head = Me.HeadAt; var body = Me.Motor.Position; run.Update(dt, new Prey { Body = body, Eye = head.ToCore(), Look = Me.TorchOn ? Me.Forward.ToCore() : Vec3d.Zero, Speed = Me.Motor.Velocity.HorizontalLength, Voice = Mathf.Clamp((Root.Online.Talk.Level - .25f) / .6f, 0, 1) }); if (finished) return;
            GhostStep(dt, run.Playing); for (int i = 0; i < items.Length; i++) if (!run.Got[i]) Turn(items[i], i, 1.4f, 1); for (int i = 0; i < stations.Length; i++) Turn(stations[i], i, 1.5f, ((Nursery)run).Ready(i) ? 1 : .08f);
            foreach (var e in eyes) { if (e.Phase < 0) continue; if (e.Node.Position.DistanceTo(head) < 4.2f) { e.Phase = -1; e.Node.Visible = false; if (GD.Randf() < .4f) Audio.Play("whisper", e.Node.Position, .6f); continue; } e.Node.Visible = Mathf.Sin(time * .8f + e.Phase) > -.7f || Mathf.Sin(time * 7 + e.Phase) > 0; }
            Monsters(dt); Me.Frozen = run.Held; Heart(dt, run.Playing ? Mathf.Clamp(1 - (float)run.Danger / style.Range, 0, 1) * (run is Hospital && run.Seen == 0 ? .4f : 1) : 0); if (run is Nursery n) MusicBox(n, dt); ShowHud();
        }
        void Turn(Thing t, int i, float speed, float power)
        {
            var turn = new Basis(Vector3.Up, time * speed); var lift = Vector3.Up * Mathf.Sin(time * 2 + i) * .08f; foreach (var (part, pivot) in t.Parts) { var off = pivot - t.At; View.MovePart(part, pivot, lift + turn * off - off, turn); } t.Shine.Position = t.At + lift; var c = t.Color; c.A = power * (.75f + .25f * Mathf.Sin(time * 3 + i)); t.Shine.SetInstanceShaderParameter("color", c);
        }
        void Monsters(float dt)
        {
            Doll near = null; float best = 1e9f; for (int i = 0; i < run.Mobs.Count; i++)
            {
                var m = run.Mobs[i]; var d = dolls[i]; var at = m.Bot.At.ToGodot(); float dir = (float)m.Bot.Dir, far = at.DistanceTo(Me.HeadAt); bool still = run is Hospital && !m.Moving; if (run is Krampus && (bells[i] -= dt) <= 0 && Krampus.Bells(m) is double ring && ring > 0) { bells[i] = .5f * (1.15f - (float)ring * .6f); Audio.Play("chime", at + Vector3.Up * 1.5f, .15f + .6f * (float)ring, (float)GD.RandRange(2.6, 3.2)); } d.Hunting = m.Mode == "chase" || m.Mode == "pounce" || (run is Hospital && m.Near < 6); d.Crouch = (float)m.Crouch; if (run is Nursery) d.Eyes(m.Mode != "asleep");
                var f = new Vector3(Mathf.Sin(dir), 0, Mathf.Cos(dir)); var to = Me.HeadAt - at; to.Y = 0; float look = d.Hunting || run.Seen > 0 || run is Nursery ? Mathf.Clamp(-Mathf.RadToDeg(f.SignedAngleTo(to, Vector3.Up)), -70, 70) : m.Bot.Listening ? Mathf.Sin(time * 1.6f) * 50 : 0; if (!still) d.Look = Mathf.Lerp(d.Look, look, Mathf.Min(1, dt * 7));
                float went = d.GlobalPosition.DistanceTo(at); d.Move(at, f, still ? 0 : dt); if (went < 1.5f) steps[i] += went; if (steps[i] > .85f) { steps[i] = 0; if (far < 24) Audio.Play(run is Hospital ? "creak" : run is FurDen ? "soft" : "wood", at, run is Hospital ? .35f : .8f, (float)GD.RandRange(.7, .9)); } if (far < best) { best = far; near = d; }
            }
            if (near != null) LevelView.SetLamp(near.Lamp != null ? near.Lamp.GlobalPosition + Vector3.Down * .2f : near.Face, style.Lamp * (.9f + .1f * Mathf.Sin(time * 13)), near.Lamp != null ? 11 : 4.5f); if (!(run is FurDen)) return; purr -= dt; if (purr > 0 || best > 24) return; purr = 1.15f; Audio.Play("purr", near.Face, Mathf.Max(.12f, 1 - best / 24));
        }
        static readonly float[] Tune = { 523, 659, 784, 659, 587, 698, 880, 698 };
        void MusicBox(Nursery n, float dt)
        {
            if (!run.Playing || n.Music <= 0) return; note -= dt; if (note > 0) return; float k = (float)(n.Music / n.Full); note = .42f + (1 - k) * .5f; Audio.Play("chime", Me.HeadAt + Vector3.Down * .5f, .55f, Tune[noteAt++ % Tune.Length] / 523 * (.78f + .22f * k) * (k < Nursery.CreepBelow && noteAt % 3 == 0 ? .94f : 1));
        }
        void ShowHud()
        {
            string msg = style.Idle; var c = new Color(.86f, .86f, .88f); if (run.Open) { msg = run is FurDen ? "RUN to the EXIT gate! FURAS is ENRAGED!" : run is Krampus ? "RUN to the EXIT in the east!" : "RUN to the EXIT gate!"; c = Green; } else if (run.Mobs.Any(m => m.Mode == "telegraph")) { msg = "HE IS ABOUT TO POUNCE! Sidestep!"; c = Red; } else if (run is Hospital ? run.Danger < 10 : run.Seen > 0) { bool frozen = run is Hospital && run.Seen == 0; msg = frozen ? "Frozen. Keep the beam on them." : run is Nursery n && n.Music > 0 ? "The music fades. She creeps..." : style.Seen; c = frozen ? Yellow : Red; }
            string left = style.Items + " " + run.Count + "/" + run.Items.Count; if (run is Nursery q) { int k = Mathf.CeilToInt((float)(q.Music / q.Full) * 12); left += "   Music " + new string('|', k) + new string('.', 12 - k); } if (run.Difficulty != Difficulty.Normal) left += "   " + run.Difficulty.Name.ToUpperInvariant(); Hud.Show(GameRoot.Clock(run.RunTime), msg, c, run.Intro > 0 ? left + "   Starts in " + Math.Ceiling(run.Intro) : left);
        }
        void On(Hunt.Event e, int n, Vec3d where)
        {
            var at = where.ToGodot(); switch (e)
            {
                case Hunt.Event.Go: Root.Toast(style.Go); break;
                case Hunt.Event.Item: int i = Array.FindIndex(items, t => t.At.DistanceTo(at) < 1.2f); foreach (var (part, _) in items[i].Parts) View.Parts[part].Visible = false; items[i].Shine.Visible = false; Root.Toast(string.Format(style.Item, n, run.Items.Count)); Audio.Play(run is Catacombs ? "scream" : run is Nursery ? "whisper" : "coin", at, run is Catacombs ? .7f : 1, run is Catacombs ? 1.5f : .8f); Haptic(.7, 200); break;
                case Hunt.Event.Checkpoint: Root.Toast("Checkpoint saved"); break;
                case Hunt.Event.Wake: Add(run.Mobs[n]); Root.Toast(style.Wakes); Audio.Play(run is FurDen ? "screech" : "scream", at, .8f, .75f); break;
                case Hunt.Event.Gate: View.Parts[1].Visible = false; gate.SetInstanceShaderParameter("color", new Color(.2f, 1, .4f)); Audio.Play("win", Me.HeadAt, .6f); Audio.Play("metal", at, 1, .6f); Root.Toast("The gate is open! Run to the EXIT!"); break;
                case Hunt.Event.Alert: Audio.Play(run is FurDen ? "screech" : "scream", at, .6f, .7f); break;
                case Hunt.Event.Telegraph: Audio.Play("growl", at); break; case Hunt.Event.Pounce: Audio.Play("screech", at); break;
                case Hunt.Event.Noise: Audio.Play("bones", at); Haptic(.5, 120); Root.Toast("Bones crack!"); break;
                case Hunt.Event.WindUp: Audio.Play("go", at, .7f); Haptic(.6, 160); Root.Toast("Music box wound up"); break;
                case Hunt.Event.Silence: Audio.Play("scream", dolls[0].Face, .8f, .8f); Haptic(.9, 300); Root.Toast("The music stopped! She is awake!"); break; case Hunt.Event.Frozen: Root.Toast("She froze again."); break; case Hunt.Event.Lost: Root.Toast("He lost you. Stay quiet..."); break;
                case Hunt.Event.Caught: Root.Scare(style.Model); Root.Toast(style.Caught); break;
                case Hunt.Event.OutOfRespawns: Root.Toast("No respawns left. Starting over."); break;
                case Hunt.Event.Respawn: MoveTo(where); if (run.Difficulty.Respawns is int max) Root.Toast($"Respawn {n} of {max}{(n == max ? " (the last one!)" : "")}"); Root.Toast(style.Back); break;
                case Hunt.Event.Restart: Me.Frozen = false; finished = true; Root.Travel(View.Layout.Id, Root.Online.Active ? new Newtonsoft.Json.Linq.JObject() : null); break;
            }
        }
        /// <summary>Narzędzie do podglądu: staje kilka metrów przed potworem, w miejscu bez przeszkód.</summary>
        public void Meet()
        {
            var b = run.Mobs[0].Bot; for (double far = 3.6; far > 1.2; far -= .3) for (int k = 0; k < 24; k++) { double a = b.Dir + k * Math.PI / 12; var p = new Vec3d(b.X + Math.Sin(a) * far, 1, b.Z + Math.Cos(a) * far); if (!BagaBoo.Core.World.Sight.Clear(View.Layout.Motor.Obstacles, new Vec3d(b.X, 1, b.Z), p)) continue; b.Dir = a; Me.MoveTo(p); Me.Motor.FaceWorldYaw(a); return; }
        }
        /// <summary>Narzędzie do próby całego przebiegu: daje się raz złapać, potem staje przy kolejnych przedmiotach i w wyjściu.</summary>
        public string Play(bool hide)
        {
            if (finished) return "koniec"; if (!run.Playing) return "czekam"; string s; if (run.RespawnsUsed == 0 && run.Count == 1 && !hide) { var b = run.Mobs[0].Bot; Me.MoveTo(new Vec3d(b.X, 1, b.Z)); if (run is Nursery) return "przy lalce"; s = "daję się złapać"; } else { int i = Enumerable.Range(0, items.Length).FirstOrDefault(k => !run.Got[k], -1); if (i >= 0) { var it = run.Items[i]; Me.MoveTo(new Vec3d(it.x, 1, it.z)); s = "przedmiot " + i; } else { var b = View.Layout.Portals[run.Exit].Box; Me.MoveTo(new Vec3d((b.Min.X + b.Max.X) / 2, 1, (b.Min.Z + b.Max.Z) / 2)); s = "wyjście"; } }
            return s + $" zebrane {run.Count} potwory {run.Mobs.Count} odrodzenia {run.RespawnsUsed} brama {run.Open}";
        }
        /// <summary>Pierwsze drzwi to EXIT za bramą, drugie wracają do sali Levels bez nagrody.</summary>
        public override void Door(int index)
        {
            if (index != run.Exit || finished) return; finished = true; run.Leave(); string id = View.Layout.Id; Root.Toast(style.Escaped); Audio.Play("win", Me.HeadAt); Root.Pay(id, run.RewardFirst, run.RewardRepeat, style.Label); bool best = Root.RecordTime(id, run.RunTime); GhostFinish(best && !run.Carried, run.RunTime); Root.Persist();
        }
    }
}
