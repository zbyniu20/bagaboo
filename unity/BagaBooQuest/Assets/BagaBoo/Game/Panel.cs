using System;
using System.Collections.Generic;
using UnityEngine;

namespace BagaBoo.Game
{
    /// <summary>Panel w świecie obsługiwany laserem z dowolnej dłoni (spust) albo dotknięciem palcem.</summary>
    public sealed class Panel : MonoBehaviour
    {
        sealed class Button { public Rect Area; public Action Click; public MeshRenderer Back; public Color Base; }
        readonly List<Button> buttons = new List<Button>(); Materials mats; float width, height; Button hot; static Font font; readonly MaterialPropertyBlock block = new MaterialPropertyBlock(); static readonly int ColorId = Shader.PropertyToID("_Color");
        public static Panel Create(Materials mats, float w, float h, Color back) { var p = new GameObject("Panel").AddComponent<Panel>(); p.mats = mats; p.width = w; p.height = h; p.Quad(0, 0, w, h, back, 0); p.Quad(0, h / 2 - .012f, w, .012f, new Color(.95f, .55f, .12f), .001f); return p; }
        MeshRenderer Quad(float x, float y, float w, float h, Color c, float z)
        {
            var o = new GameObject("quad"); o.transform.SetParent(transform, false); o.transform.localPosition = new Vector3(x, y, -z); o.transform.localScale = new Vector3(w, h, 1); o.AddComponent<MeshFilter>().sharedMesh = UnitQuad; var r = o.AddComponent<MeshRenderer>(); r.sharedMaterial = mats.Ui; Tint(r, c); r.sortingOrder = (int)(z * 1000); return r;
        }
        static Mesh quad; static Mesh UnitQuad { get { if (quad != null) return quad; quad = new Mesh { vertices = new[] { new Vector3(-.5f, -.5f), new Vector3(.5f, -.5f), new Vector3(.5f, .5f), new Vector3(-.5f, .5f) }, uv = new[] { Vector2.zero, Vector2.right, Vector2.one, Vector2.up }, normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; return quad; } }
        void Tint(Renderer r, Color c) { block.SetColor(ColorId, c); r.SetPropertyBlock(block); }
        public TextMesh Text(string s, float x, float y, float size, Color c, TextAnchor anchor = TextAnchor.MiddleCenter)
        {
            font ??= Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); var o = new GameObject("text"); o.transform.SetParent(transform, false); o.transform.localPosition = new Vector3(x, y, -.006f); var t = o.AddComponent<TextMesh>(); t.font = font; t.fontSize = 72; t.characterSize = size * .14f; t.anchor = anchor; t.alignment = TextAlignment.Center; t.color = c; t.text = s;
            var r = o.GetComponent<MeshRenderer>(); r.sharedMaterial = font.material; r.sortingOrder = 6; return t;
        }
        public void AddButton(string label, float x, float y, float w, float h, Action click, bool enabled = true)
        {
            var c = enabled ? new Color(.20f, .16f, .24f) : new Color(.10f, .09f, .11f); var r = Quad(x, y, w, h, c, .003f); Text(label, x, y, h * .36f, enabled ? Color.white : new Color(.45f, .43f, .48f)); if (enabled) buttons.Add(new Button { Area = new Rect(x - w / 2, y - h / 2, w, h), Click = click, Back = r, Base = c });
        }
        /// <summary>Zwraca punkt trafienia lasera w panel, jeśli jest.</summary>
        public bool Point(Ray ray, bool click, out Vector3 at, out bool overButton)
        {
            at = default; overButton = false; var o = transform.InverseTransformPoint(ray.origin); var d = transform.InverseTransformDirection(ray.direction); if (d.z <= .01f) return false; float t = -o.z / d.z; if (t < 0 || t > 8) return false; var p = o + d * t; if (Mathf.Abs(p.x) > width / 2 || Mathf.Abs(p.y) > height / 2) return false;
            at = transform.TransformPoint(p); Button b = null; foreach (var q in buttons) if (q.Area.Contains(new Vector2(p.x, p.y))) b = q; Highlight(b); overButton = b != null; if (click && b != null) b.Click(); return true;
        }
        public void Highlight(object b) { if (hot == b) return; if (hot != null) Tint(hot.Back, hot.Base); hot = (Button)b; if (hot != null) Tint(hot.Back, new Color(.95f, .45f, .10f)); }
        public void PlaceBefore(Transform head, float distance) { var f = head.forward; f.y = 0; if (f.sqrMagnitude < .01f) f = Vector3.forward; f.Normalize(); transform.SetPositionAndRotation(head.position + f * distance + Vector3.down * .05f, Quaternion.LookRotation(f)); }
    }
}
