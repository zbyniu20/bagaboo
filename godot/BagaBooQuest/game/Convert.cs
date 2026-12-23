using BagaBoo.Core;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Rdzeń i Godot mają te same osie (prawoskrętne, przód = -Z), zmienia się tylko precyzja.</summary>
    public static class Convert
    {
        public static Vector3 ToGodot(this Vec3d v) => new Vector3((float)v.X, (float)v.Y, (float)v.Z);
        public static Vec3d ToCore(this Vector3 v) => new Vec3d(v.X, v.Y, v.Z);
        public static Quaternion ToGodot(this Quatd q) => new Quaternion((float)q.X, (float)q.Y, (float)q.Z, (float)q.W);
        public static Quatd ToCore(this Quaternion q) => new Quatd(q.X, q.Y, q.Z, q.W);
        /// <summary>Obrót postaci w stopniach: pitch w dół, yaw w prawo, roll w lewo (kolejność: yaw, pitch, roll).</summary>
        public static Quaternion Turn(float pitch, float yaw, float roll) => new Quaternion(Vector3.Up, -Mathf.DegToRad(yaw)) * new Quaternion(Vector3.Right, -Mathf.DegToRad(pitch)) * new Quaternion(Vector3.Back, Mathf.DegToRad(roll));
        public static Quaternion Look(Vector3 forward, Vector3 up) => Basis.LookingAt(forward, up).GetRotationQuaternion();
        public static Quaternion Between(Vector3 from, Vector3 to) => new Quaternion(from.Normalized(), to.Normalized());
        public static Color Linear(this Color c) => c.SrgbToLinear();
    }
}
