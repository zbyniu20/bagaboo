using Godot;

namespace BagaBoo.Game
{
    /// <summary>Wynik i zegar trybu nad linią wzroku. Napisy zmieniają się tylko wtedy, gdy zmienia się treść.</summary>
    public sealed partial class Hud : Node3D
    {
        Label3D time, main, sub;
        public static Hud Create(PlayerRig rig)
        {
            var h = new Hud { Name = "Hud", Position = new Vector3(0, .40f, -1.5f), RotationDegrees = new Vector3(14, 0, 0) }; rig.Eyes.AddChild(h); h.time = h.Line(.095f, .055f); h.main = h.Line(.052f, -.03f); h.sub = h.Line(.032f, -.085f); return h;
        }
        Label3D Line(float size, float y) { var l = Panel.Label("", size, Colors.White); l.Position = new Vector3(0, y, 0); l.OutlineSize = 18; l.OutlineModulate = new Color(0, 0, 0, .8f); l.NoDepthTest = true; l.RenderPriority = 38; l.OutlineRenderPriority = 37; AddChild(l); return l; }
        public void Show(string clock, string text, Color color, string small) { Set(time, clock, Colors.White); Set(main, text, color); Set(sub, small, new Color(.86f, .82f, .80f)); }
        static void Set(Label3D l, string t, Color c) { t = Say.T(t); if (l.Text != t) l.Text = t; if (l.Modulate != c) l.Modulate = c; }
        public string Text => time.Text + " | " + main.Text + " | " + sub.Text;
    }
}
