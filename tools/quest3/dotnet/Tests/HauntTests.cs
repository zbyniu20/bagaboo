using System;
using System.Collections.Generic;
using BagaBoo.Core.Rules;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    public class HauntTests
    {
        /// <summary>Zegar Staff room (core/hauntlogic.js STAFF): bez dwóch takich samych zdarzeń z rzędu, coraz częściej, jedno zgaśnięcie świateł na 6 s.</summary>
        [Test]
        public void StaffRoomGetsWorseAndGoesDarkOnce()
        {
            var r = new Random(3); var h = new StaffHaunt(r.NextDouble); int dark = 0, back = 0; double t = 0, darkAt = 0, lit = 0; StaffHaunt.Event? last = null; var times = new List<double>();
            for (; t < 900; t += .05) { var e = h.Tick(.05, out bool a, out bool b); if (a) { dark++; darkAt = t; } if (b) { back++; lit = t; } if (h.Dark >= 0) Assert.That(e, Is.Null); if (e != null) { Assert.That(e, Is.Not.EqualTo(last)); last = e; times.Add(t); } }
            Assert.That((dark, back), Is.EqualTo((1, 1))); Assert.That(darkAt, Is.EqualTo(204).Within(.2)); Assert.That(lit - darkAt, Is.EqualTo(6).Within(.2)); Assert.That(times[0], Is.EqualTo(12).Within(.2)); for (int i = 1; i < times.Count; i++) Assert.That(times[i] - times[i - 1], Is.InRange(5.5, 33)); Assert.That(h.Dread, Is.EqualTo(1));
        }
        [Test]
        public void MannequinsCreepButNeverTouch()
        {
            (double, double) home = (-5, -4), at = home, me = (0, 0); int steps = 0; while (StaffHaunt.Creep(at, home, me, new[] { at }) is { } n && steps < 100) { at = n; steps++; } Assert.That(steps, Is.GreaterThan(5)); Assert.That(Math.Sqrt(at.Item1 * at.Item1 + at.Item2 * at.Item2), Is.InRange(1.8, 2.2)); Assert.That(StaffHaunt.Creep(home, home, me, new[] { (-4.7, -3.8) }), Is.Null, "za blisko innego");
        }
    }
}
