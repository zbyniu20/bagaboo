using System;
using System.Collections.Generic;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Jeden obraz rysowany w pamięci i pokazany na wielu ekranach: każdy ekran to jedno wywołanie rysowania. Obraz powstaje na nowo tylko po zmianie.</summary>
    public sealed partial class TerminalScreen : Node
    {
        sealed partial class Canvas : Control { public TerminalScreen Owner_; public override void _Draw() => Owner_.Paint(); }
        public static readonly Font Mono = GD.Load<Font>("res://fonts/VT323.ttf"), Serif = GD.Load<Font>("res://fonts/IMFellEnglishSC.ttf");
        public static readonly Color Bone = new Color("e8dcc6"), Blood = new Color("ff3b2a"), Amber = new Color("ffb454"), Dim = new Color("b88442"), Dark = new Color("3a1812"), Grey = new Color("b8a78a"), Gold = new Color("ffd27a");
        readonly List<(string id, Rect2 area, Action click)> buttons = new List<(string, Rect2, Action)>(); readonly List<(MeshInstance3D mesh, Vector2 size)> places = new List<(MeshInstance3D, Vector2)>();
        SubViewport view; Canvas canvas; ShaderMaterial look; Action<TerminalScreen> draw; string hover;
        public Vector2I Size { get; private set; }
        public static TerminalScreen Create(Node parent, int w, int h, Action<TerminalScreen> draw, bool lines)
        {
            var s = new TerminalScreen { Name = "Screen", Size = new Vector2I(w, h), draw = draw }; parent.AddChild(s); s.view = new SubViewport { Size = s.Size, Disable3D = true, RenderTargetUpdateMode = SubViewport.UpdateMode.Once, TransparentBg = false, Msaa2D = Viewport.Msaa.Disabled }; s.AddChild(s.view);
            s.canvas = new Canvas { Owner_ = s, Size = s.Size }; s.view.AddChild(s.canvas); s.look = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/screen.gdshader") }; s.look.SetShaderParameter("picture", s.view.GetTexture()); s.look.SetShaderParameter("lines", lines ? 1f : 0f); return s;
        }
        public void Place(Node3D parent, Transform3D at, float w, float h) { var m = new MeshInstance3D { Mesh = new QuadMesh { Size = new Vector2(w, h), Material = look }, Transform = at, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; parent.AddChild(m); places.Add((m, new Vector2(w, h))); }
        public void Refresh() { canvas.QueueRedraw(); view.RenderTargetUpdateMode = SubViewport.UpdateMode.Once; }
        void Paint() { buttons.Clear(); draw(this); }

        // ---------- rysowanie ----------
        public void Fill(float x, float y, float w, float h, Color c) => canvas.DrawRect(new Rect2(x, y, w, h), c);
        public void Frame(float x, float y, float w, float h, Color c, float line = 2) => canvas.DrawRect(new Rect2(x, y, w, h), c, false, line);
        public void Disc(float x, float y, float r, Color c) => canvas.DrawCircle(new Vector2(x, y), r, c);
        public void Shape(Color c, params Vector2[] points) => canvas.DrawColoredPolygon(points, c);
        /// <summary>Napis wyśrodkowany w pionie na y. align: 0 od lewej, 1 środek, 2 do prawej.</summary>
        /// <param name="most">Największa szerokość: dłuższe tłumaczenie dostaje mniejsze litery.</param>
        public void Text(string s, float x, float y, int size, Color c, int align = 0, Font font = null, float most = 0) => Row(Say.T(s), x, y, size, c, align, font, most);
        /// <summary>Napis bez tłumaczenia: nazwy własne i wiersze z Wrap.</summary>
        public void Row(string s, float x, float y, int size, Color c, int align = 0, Font font = null, float most = 0)
        {
            font ??= Mono; if (most > 0) while (size > 10 && font.GetStringSize(s, HorizontalAlignment.Left, -1, size).X > most) size--; float w = font.GetStringSize(s, HorizontalAlignment.Left, -1, size).X, up = font.GetAscent(size), down = font.GetDescent(size); canvas.DrawString(font, new Vector2(x - w * align / 2, y + (up - down) / 2), s, HorizontalAlignment.Left, -1, size, c);
        }
        /// <summary>Tłumaczy cały tekst i dzieli go na wiersze (rysuje je Row).</summary>
        public List<string> Wrap(string s, float width, int size, Font font = null)
        {
            font ??= Mono; s = s.StartsWith("- ") ? "- " + Say.T(s.Substring(2)) : Say.T(s); var r = new List<string>(); string line = ""; foreach (var word in s.Split(' ')) { string t = line == "" ? word : line + " " + word; if (line != "" && font.GetStringSize(t, HorizontalAlignment.Left, -1, size).X > width) { r.Add(line); line = word; } else line = t; } if (line != "") r.Add(line); return r;
        }
        public bool Hot(string id) => hover == id;
        public void Button(string id, float x, float y, float w, float h, Action click) => buttons.Add((id, new Rect2(x, y, w, h), click));
        /// <summary>Przycisk z ramką; on = wybrany (pełny kolor).</summary>
        public void Key(string id, string label, float x, float y, float w, float h, int size, Color c, bool on, Action click)
        {
            bool hot = click != null && Hot(id); Fill(x, y, w, h, on ? hot ? c.Lightened(.25f) : c : new Color(1, 1, 1, hot ? .16f : .05f)); Frame(x + 1, y + 1, w - 2, h - 2, on ? c : hot ? Grey : Dark); Text(label, x + w / 2, y + h / 2, size, on ? new Color("120403") : click == null ? new Color("6a5c4c") : Grey, 1, null, w - 10); if (click != null) Button(id, x, y, w, h, click);
        }

        // ---------- laser ----------
        public bool Point(Vector3 from, Vector3 dir, bool click, out Vector3 at, out bool over)
        {
            at = default; over = false; float best = 7; int hit = -1; Vector2 p = default; for (int i = 0; i < places.Count; i++)
            {
                var g = places[i].mesh.GlobalTransform; var inv = g.AffineInverse(); var o = inv * from; var d = inv.Basis * dir; if (d.Z >= -.01f || o.Z <= 0) continue; float t = -o.Z / d.Z; if (t > best) continue; var q = o + d * t; var s = places[i].size; if (Mathf.Abs(q.X) > s.X / 2 || Mathf.Abs(q.Y) > s.Y / 2) continue; best = t; hit = i; p = new Vector2((q.X / s.X + .5f) * Size.X, (.5f - q.Y / s.Y) * Size.Y); at = g * q;
            }
            if (hit < 0) return false; string id = null; Action act = null; foreach (var b in buttons) if (b.area.HasPoint(p)) { id = b.id; act = b.click; } over = id != null; if (id != hover) { hover = id; Refresh(); } if (click && act != null) { act(); Refresh(); } return true;
        }
        public void Leave() { if (hover == null) return; hover = null; Refresh(); }
        /// <summary>Naciska przycisk po nazwie (narzędzia i testy).</summary>
        public bool Press(string id) { foreach (var b in buttons) if (b.id == id) { b.click(); Refresh(); return true; } return false; }
    }
}
