using System;
using System.Linq;
using BagaBoo.Core;
using BagaBoo.Core.Player;
using BagaBoo.Core.Rules;
using Godot;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Game
{
    /// <summary>Last Tile: pokazuje rundę LastTile, rusza płytkami i ich kolizjami.</summary>
    public sealed partial class LastTileLevel : ModeLevel
    {
        LastTile round; Obstacle[] solid; Vector3[] home; readonly float[] fall = new float[LastTile.Count]; int tick; float openZ;
        protected override (string, string[]) Intro => ("Last Tile", new[] { "The floor is made of tiles over a bottomless pit. Every few seconds a tile turns red and falls.", "Move to a safe tile before yours drops. The pace gets faster and faster.", "The last one standing wins 200 Bagabucks (2+ players).", "Playing alone? Survive 60 seconds or more for a reward. Your best time is saved." });

        protected override void Build()
        {
            solid = Enumerable.Range(1, LastTile.Count).Select(n => View.Layout.Parts[n]).ToArray(); home = solid.Select(o => ((o.Box.Min + o.Box.Max) * .5).ToGodot()).ToArray(); round = new LastTile(this, On) { Move = MoveTo }; openZ = (float)View.Layout.Motor.Bounds.Max.Z; Restore(); LevelView.SetGlow(new Color(9, 3.2f, .5f), -5);   // łuna z przepaści
        }
        /// <summary>W trakcie rundy nie można wrócić na platformę startową; po upadku zostaje balkon.</summary>
        void Fence(double minZ, double maxZ, double side) { var m = View.Layout.Motor; var b = m.Bounds; m.Bounds = new Box(-side, b.Min.Y, minZ, side, b.Max.Y, maxZ); }
        void Restore()
        {
            var m = View.Layout.Motor; for (int i = 0; i < solid.Length; i++) { if (!m.Obstacles.Contains(solid[i])) m.Obstacles.Add(solid[i]); fall[i] = 0; View.Parts[i + 1].Visible = true; View.MovePart(i + 1, home[i], Vector3.Zero, Basis.Identity); View.Tint(i + 1, Plain(i)); } m.Generation++;
        }
        /// <summary>Szachownica w kolorach oryginału; siła barwy mała, żeby zostało wypalone światło.</summary>
        static Color Plain(int i) => ((i + i / LastTile.Side) & 1) == 0 ? new Color(.16f, .06f, .42f, .42f) : new Color(.05f, .13f, .40f, .42f);
        void On(LastTile.Event e, int i)
        {
            switch (e)
            {
                case LastTile.Event.Started: Restore(); Fence(-16.6, LastTile.EdgeZ - .1, 16.6); Root.Toast("Stay on the floor! Red tiles fall in 2 s."); Audio.Play("go", Me.HeadAt); break;
                case LastTile.Event.Warn: Audio.Play("creak", home[i], .6f, 1.4f); break;
                case LastTile.Event.Drop: View.Layout.Motor.Obstacles.Remove(solid[i]); View.Layout.Motor.Generation++; fall[i] = .001f; Audio.Play("crash", home[i], .9f); break;
                case LastTile.Event.Fell: Fence(13.9, 16.6, 14); Root.Toast("You fell!"); Audio.Play("crash", Me.HeadAt, .8f, .7f); Haptic(.8, 300); break;
                case LastTile.Event.Over: Results(); break;
                case LastTile.Event.Cleared: Restore(); Fence(-16.6, openZ, 16.6); MoveTo(new Vec3d(0, 1, 14)); break;
            }
        }
        void Results()
        {
            int s = round.Seconds; if (round.Alone) { if (Root.RecordScore("lasttile", s)) Root.Toast("New record: " + s + " s"); if (s >= LastTile.SoloPar) { Root.Toast("You survived " + s + " s!"); Root.Pay("lasttile", LastTile.SoloPrize, LastTile.SoloPrize, "survived Last Tile"); } else Root.Toast("You lasted " + s + " s. Reach " + (int)LastTile.SoloPar + " s for a reward."); }
            else if (round.Won) { Root.Toast(round.Alive.Count > 1 ? "You survived!" : "You are the last one standing!"); Audio.Play("win", Me.HeadAt); Root.Pay("lasttile", LastTile.Prize, LastTile.Prize, "won Last Tile"); } else if (round.Out) Root.Toast("You fell. Better luck next time!"); Root.Persist();
        }
        protected override void Tick(float dt)
        {
            round.Update(dt, Me.Motor.Position); bool warn = false; float k = (Mathf.Sin((float)round.Clock * 16) + 1) / 2;
            for (int i = 0; i < LastTile.Count; i++)
            {
                if (round.Tiles[i] == 'w') { warn = true; View.Tint(i + 1, new Color(1, .06f + .12f * k, .04f, .55f + .4f * k)); View.MovePart(i + 1, home[i], new Vector3((GD.Randf() - .5f) * .03f, 0, 0), Basis.Identity); }
                else if (fall[i] > 0) { fall[i] += dt; float t = fall[i], y = -7 * t * t; if (y < -16) { fall[i] = 0; View.Parts[i + 1].Visible = false; } else View.MovePart(i + 1, home[i], Vector3.Up * y, new Basis(Vector3.Right, t) * new Basis(Vector3.Back, t * ((i & 1) == 0 ? .7f : -.7f))); }
            }
            if (warn && round.Phase == "play") { int n = (int)(round.Clock * 2); if (n != tick) { tick = n; Audio.Play("click", Me.HeadAt, .4f); } }
            string clock = GameRoot.Clock(round.Phase == "play" ? round.RoundTime : Math.Ceiling(Math.Max(0, round.T))); var (text, c) = round.Phase == "wait" ? ("Round starts soon", Amber) : round.Phase == "results" ? (round.Alone ? "Survived " + round.Seconds + " s" : round.Won ? "You win! +200" : "Round over", Green) : round.Out ? ("You fell. Watch the others.", Red) : round.RoundTime < LastTile.FirstFall ? ("Get ready... first tile falls in " + Math.Ceiling(LastTile.FirstFall - round.RoundTime), Amber) : ("Keep moving! Avoid red tiles.", Yellow);
            Hud.Show(clock, text, c, "Tiles left: " + round.Left + (round.Alone ? "" : "   Alive: " + round.Alive.Count));
        }
        public override void Receive(JObject data, int from) => round.Receive(data, from);
    }
}
