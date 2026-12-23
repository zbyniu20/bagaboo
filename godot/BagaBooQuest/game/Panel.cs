using System;
using System.Collections.Generic;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Panel w świecie obsługiwany laserem z dowolnej dłoni (spust). Przód panelu to +Z.</summary>
    public sealed partial class Panel : Node3D
    {
        sealed class Button { public Rect2 Area; public Action Click; public MeshInstance3D Back; public Color Base; }
        static readonly StringName ColorName = "color"; static readonly Color Accent = new Color(.95f, .45f, .10f);
        readonly List<Button> buttons = new List<Button>(); Materials mats; float width, height; Button hot;
        public static Panel Create(Materials mats, Node parent, float w, float h, Color back) { var p = new Panel { Name = "Panel", mats = mats, width = w, height = h }; parent.AddChild(p); p.Quad(0, 0, w, h, back, 0); p.Quad(0, h / 2 - .006f, w, .012f, new Color(.95f, .55f, .12f), .002f); return p; }
        MeshInstance3D Quad(float x, float y, float w, float h, Color c, float z)
        {
            var r = new MeshInstance3D { Mesh = new QuadMesh { Size = new Vector2(w, h), Material = mats.Ui }, Position = new Vector3(x, y, z), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, SortingOffset = z * 100 }; AddChild(r); r.SetInstanceShaderParameter(ColorName, c); return r;
        }
        public Label3D Text(string s, float x, float y, float size, Color c, HorizontalAlignment align = HorizontalAlignment.Center, float wrap = 0, float fit = 0)
        {
            s = Say.T(s); var t = Label(s, size, c); float room = align == HorizontalAlignment.Left ? width / 2 - x : 2 * (width / 2 - Mathf.Abs(x)); if (wrap == 0) Fit(t, fit > 0 ? fit : room - .04f); t.Position = new Vector3(x, y, .008f); t.HorizontalAlignment = align; t.SortingOffset = 1; if (wrap > 0) { t.AutowrapMode = TextServer.AutowrapMode.WordSmart; t.Width = wrap / t.PixelSize; } AddChild(t); return t;
        }
        /// <summary>Zmniejsza za długi napis: tłumaczenia bywają dłuższe niż angielski oryginał.</summary>
        static void Fit(Label3D t, float most) { float w = ThemeDB.FallbackFont.GetMultilineStringSize(t.Text, HorizontalAlignment.Left, -1, t.FontSize).X * t.PixelSize; if (w > most) t.PixelSize *= most / w; }
        /// <summary>Napis o podanej wysokości litery w metrach.</summary>
        public static Label3D Label(string s, float size, Color c) => new Label3D { Text = s, FontSize = 64, PixelSize = size / 64f, Modulate = c, OutlineSize = 0, Shaded = false, DoubleSided = true, RenderPriority = 12, TextureFilter = BaseMaterial3D.TextureFilterEnum.LinearWithMipmapsAnisotropic };
        public void AddButton(string label, float x, float y, float w, float h, Action click, bool enabled = true, bool on = false)
        {
            var c = !enabled ? new Color(.10f, .09f, .11f) : on ? new Color(.45f, .22f, .08f) : new Color(.20f, .16f, .24f); var r = Quad(x, y, w, h, c, .004f); Text(label, x, y, h * .42f, enabled ? Colors.White : new Color(.45f, .43f, .48f), fit: w * .93f); if (enabled) buttons.Add(new Button { Area = new Rect2(x - w / 2, y - h / 2, w, h), Click = click, Back = r, Base = c });
        }
        public void AddSwatch(Color c, float x, float y, float size, Action click) { var r = Quad(x, y, size, size, c, .004f); buttons.Add(new Button { Area = new Rect2(x - size / 2, y - size / 2, size, size), Click = click, Back = r, Base = c }); }
        /// <summary>Sprawdza, czy promień trafia w panel, podświetla przycisk i go naciska.</summary>
        public bool Point(Vector3 from, Vector3 dir, bool click, out Vector3 at, out bool overButton)
        {
            at = default; overButton = false; var inv = GlobalTransform.AffineInverse(); var o = inv * from; var d = inv.Basis * dir; if (d.Z >= -.01f) return false; float t = -o.Z / d.Z; if (t < 0 || t > 8) return false; var p = o + d * t; if (Mathf.Abs(p.X) > width / 2 || Mathf.Abs(p.Y) > height / 2) return false;
            at = GlobalTransform * p; Button b = null; foreach (var q in buttons) if (q.Area.HasPoint(new Vector2(p.X, p.Y))) b = q; Highlight(b); overButton = b != null; if (click && b != null) b.Click(); return true;
        }
        void Highlight(Button b) { if (hot == b) return; hot?.Back.SetInstanceShaderParameter(ColorName, hot.Base); hot = b; hot?.Back.SetInstanceShaderParameter(ColorName, Accent); }
        public void ClearHighlight() => Highlight(null);
        /// <summary>Naciska przycisk o podanym numerze (testy automatyczne).</summary>
        public void Press(int i) => buttons[i].Click();
        /// <summary>Panel został za wysoko, za nisko, za daleko albo za plecami (np. gracz opadł na podłogę po wejściu).</summary>
        public bool Lost(Vector3 head, Vector3 forward) { var to = GlobalPosition - head; float far = to.Length(); to.Y = 0; forward.Y = 0; return Mathf.Abs(GlobalPosition.Y - head.Y) > .45f || far > 2.6f || far < .5f || (forward.LengthSquared() > .05f && to.Normalized().Dot(forward.Normalized()) < .2f); }
        public void PlaceBefore(Vector3 head, Vector3 forward, float distance) { forward.Y = 0; forward = forward.LengthSquared() < .01f ? Vector3.Forward : forward.Normalized(); GlobalTransform = new Transform3D(new Basis(Convert.Look(forward, Vector3.Up)), head + forward * distance + Vector3.Down * .05f); }
    }
}
