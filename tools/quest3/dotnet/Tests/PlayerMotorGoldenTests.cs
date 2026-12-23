using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core.Player;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    /// <summary>Trajektorie C# muszą pokrywać się z oryginalnym core/player.js uruchomionym na tych samych próbkach śledzenia.</summary>
    public class PlayerMotorGoldenTests
    {
        const double Tolerance = 1e-6;   // metry i m/s
        static readonly JArray Data = (JArray)GoldenFile.Load("locomotion.json");
        static IEnumerable<string> Ids() => Data.Select(s => (string)s["id"]);

        [TestCaseSource(nameof(Ids))]
        public void FollowsOriginalTrajectory(string id)
        {
            var s = Data.First(x => (string)x["id"] == id);
            var lvl = s["level"];
            var level = new MotorLevel { Generation = 1, MoveScale = (double)lvl["moveScale"], Bounds = new Box(-90, double.NegativeInfinity, -90, 90, 60, 90) };
            if (lvl["maxUp"] != null) level.MaxUp = (double)lvl["maxUp"];
            if (lvl["maxSpeedXZ"] != null) level.MaxSpeedXZ = (double)lvl["maxSpeedXZ"];
            if (lvl["floorY"] != null) level.FloorY = (double)lvl["floorY"];
            level.NoSlide = lvl["noSlide"] != null;
            foreach (var o in s["obstacles"]) level.Obstacles.Add(new Obstacle(ReadBox(o["b"]), o["g"] == null ? 1 : (double)o["g"]));
            foreach (var b in s["trampolines"]) level.Trampolines.Add(ReadBox(b));

            var m = new PlayerMotor(level) { SnapTurn = (bool)s["snap"], Boost = s["mod"]["boost"] != null, Size = s["mod"]["size"] == null ? 1 : (double)s["mod"]["size"] };
            m.Teleport(ReadVec(s["start"], 0));
            int squeezeAt = (int)s["squeezeAt"], i = 0, compared = 0;
            double t = 0;
            foreach (var f in s["frames"])
            {
                if (i == squeezeAt) { level.Obstacles.Add(new Obstacle(new Box(-3, 0, -3, 0.05, 3, 3))); level.Obstacles.Add(new Obstacle(new Box(-0.05, 0, -3, 3, 3, 3))); }
                var a = f["i"]; double dt = (double)a[0]; t += dt;
                m.Update(dt, t, new MotorInput { Presenting = true, HeadRotation = Quatd.Identity, Head = ReadVec(a, 1), LeftHand = ReadVec(a, 4), RightHand = ReadVec(a, 7), RightStickX = (double)a[10] });
                if (f["o"] is JArray o)
                {
                    var got = new[] { m.Position.X, m.Position.Y, m.Position.Z, m.Velocity.X, m.Velocity.Y, m.Velocity.Z, m.HandPosition(0).X, m.HandPosition(0).Y, m.HandPosition(0).Z, m.HandPosition(1).X, m.HandPosition(1).Y, m.HandPosition(1).Z, m.RigPosition.X, m.RigPosition.Y, m.RigPosition.Z, m.Lift, m.Grounded ? 1 : 0, m.Sliding ? 1 : 0 };
                    for (int k = 0; k < got.Length; k++) Assert.That(got[k], Is.EqualTo((double)o[k]).Within(Tolerance), $"{id}: klatka {i}, wartość {k}");
                    compared++;
                }
                i++;
            }
            Assert.That(compared, Is.GreaterThan(20));
        }

        [Test]
        public void ReferenceCoversEveryMechanic()
        {
            double[][] Out(string id) => Data.First(x => (string)x["id"] == id)["frames"].Where(f => f["o"] != null).Select(f => f["o"].Select(v => (double)v).ToArray()).ToArray();
            foreach (var id in new[] { "run60", "run72", "run90", "run120", "turn", "boost", "big", "wall-bounce" }) Assert.That(Out(id).Max(o => Math.Abs(o[2] - Out(id)[0][2])), Is.GreaterThan(2), id + " musi się przemieszczać");
            foreach (var id in new[] { "belly", "dive", "paddle" }) Assert.That(Out(id).Any(o => o[17] == 1), id + " musi się ślizgać");
            Assert.That(Out("noslide").All(o => o[17] == 0));
            Assert.That(Out("climb").Max(o => o[1]), Is.GreaterThan(1.5));
            Assert.That(Out("climb-slippery").Max(o => o[1]), Is.LessThan(Out("climb").Max(o => o[1])));
            Assert.That(Out("jump").Max(o => o[1]), Is.GreaterThan(1));
            Assert.That(Out("tramp").Max(o => o[1]), Is.GreaterThan(4));
            Assert.That(Out("short").Max(o => o[15]), Is.GreaterThan(0.29));
            Assert.That(Out("pit").Min(o => o[1]), Is.LessThan(0.3));
        }

        static Vec3d ReadVec(JToken a, int i) => new Vec3d((double)a[i], (double)a[i + 1], (double)a[i + 2]);
        static Box ReadBox(JToken b) => new Box((double)b[0], (double)b[1], (double)b[2], (double)b[3], (double)b[4], (double)b[5]);
    }
}
