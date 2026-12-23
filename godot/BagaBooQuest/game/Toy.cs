using System.Collections.Generic;
using System.Linq;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Składa prosty przedmiot z kolorowych brył w jedną siatkę: cały przedmiot to jedno wywołanie rysowania.</summary>
    public sealed class Toy
    {
        readonly List<Vector3> points = new List<Vector3>(), normals = new List<Vector3>(); readonly List<Color> colors = new List<Color>(); readonly List<int> index = new List<int>();
        Toy Add(PrimitiveMesh m, Transform3D at, Color c)
        {
            var a = m.GetMeshArrays(); int first = points.Count; var turn = at.Basis.Inverse().Transposed(); foreach (var p in a[(int)Mesh.ArrayType.Vertex].AsVector3Array()) points.Add(at * p); foreach (var n in a[(int)Mesh.ArrayType.Normal].AsVector3Array()) { normals.Add((turn * n).Normalized()); colors.Add(c.Linear()); } foreach (int i in a[(int)Mesh.ArrayType.Index].AsInt32Array()) index.Add(first + i); return this;
        }
        static Transform3D At(Vector3 at, Vector3 degrees) => new Transform3D(Basis.FromEuler(degrees * Mathf.Pi / 180), at);
        public Toy Box(Vector3 at, Vector3 size, Color c, Vector3 turn = default) => Add(new BoxMesh { Size = size }, At(at, turn), c);
        /// <summary>Walec albo stożek wzdłuż Y.</summary>
        public Toy Tube(Vector3 at, float top, float bottom, float height, Color c, Vector3 turn = default, int sides = 14) => Add(new CylinderMesh { TopRadius = top, BottomRadius = bottom, Height = height, RadialSegments = sides, Rings = 0 }, At(at, turn), c);
        public Toy Ball(Vector3 at, float radius, Color c, Vector3? squash = null, int sides = 14) => Add(new SphereMesh { Radius = radius, Height = radius * 2, RadialSegments = sides, Rings = sides / 2 }, new Transform3D(Basis.FromScale(squash ?? Vector3.One), at), c);
        /// <summary>Płaska tarcza strzelecka zwrócona do +Z (rings pierścieni na przemian).</summary>
        public Toy Target(Vector3 at, float radius, int rings, Vector3 turn = default) { for (int i = rings; i >= 1; i--) { var t = At(at, turn); t.Origin += t.Basis.Z * (rings - i) * .004f; Tube(t.Origin, radius * i / rings, radius * i / rings, .006f, i % 2 == 1 ? new Color("c01818") : new Color("f4ecdc"), turn + Vector3.Right * 90, 24); } return this; }
        public MeshInstance3D Build(Materials mats, Node parent, Vector3 at = default)
        {
            var o = new MeshInstance3D { Mesh = LevelView.Surface(points.ToArray(), index.ToArray(), mats.Vertex, 0, (Mesh.ArrayType.Normal, normals.ToArray()), (Mesh.ArrayType.Color, colors.ToArray())), Position = at, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; parent.AddChild(o); return o;
        }
    }
}
