using BagaBoo.Core;
using UnityEngine;

namespace BagaBoo.Game
{
    /// <summary>Rdzeń liczy w osiach oryginału (przód = -Z), Unity ma przód = +Z: zamiana to odbicie osi Z.</summary>
    public static class Axes
    {
        public static Vector3 ToUnity(this Vec3d v) => new Vector3((float)v.X, (float)v.Y, -(float)v.Z);
        public static Vec3d ToCore(this Vector3 v) => new Vec3d(v.x, v.y, -v.z);
        public static Quaternion ToUnity(this Quatd q) => new Quaternion(-(float)q.X, -(float)q.Y, (float)q.Z, (float)q.W);
        public static Quatd ToCore(this Quaternion q) => new Quatd(-q.x, -q.y, q.z, q.w);
        public static Vector3 Center(this Box b) => ((b.Min + b.Max) * 0.5).ToUnity();
        public static Vector3 Size(this Box b) { var s = b.Max - b.Min; return new Vector3((float)s.X, (float)s.Y, (float)s.Z); }
    }
}
