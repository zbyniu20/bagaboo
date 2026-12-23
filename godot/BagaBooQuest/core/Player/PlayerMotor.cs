using System;
using System.Collections.Generic;

namespace BagaBoo.Core.Player
{
    public sealed class Obstacle
    {
        public Box Box;
        public double Grip = 1;      // śliskie ściany mają mniej niż 1
        public string Material;      // dźwięk i haptyka dotyku
        public Obstacle(Box box, double grip = 1, string material = null) { Box = box; Grip = grip; Material = material; }
    }

    /// <summary>Część stanu poziomu (obiekt L z core/engine.js), którą czyta ruch gracza.</summary>
    public sealed class MotorLevel
    {
        public const double LobbyMoveScale = 1.15;
        public int Generation;
        public readonly List<Obstacle> Obstacles = new List<Obstacle>();
        public readonly List<Box> Trampolines = new List<Box>();
        public readonly List<Rope> Ropes = new List<Rope>();
        public double ExtraGravity;                   // cięższy ruch w niektórych trybach (m/s2)
        public Box Bounds = new Box(-14.6, double.NegativeInfinity, -14.6, 14.6, 19.6, 14.6);
        public double FloorY = PlayerMotor.Radius;    // poziomy z przepaścią obniżają twardą podłogę
        public double MoveScale = LobbyMoveScale;
        public double MaxUp = 99, MaxSpeedXZ = 0;     // 0 = bez limitu
        public bool NoSlide, NoGlide;
    }

    /// <summary>Próbka śledzenia: pozycje w układzie platformy gracza (metry), indeks 0 = lewa dłoń, 1 = prawa.</summary>
    public struct MotorInput
    {
        public bool Presenting;                       // false: brak śledzenia (tryb komputerowy)
        public Vec3d Head, LeftHand, RightHand;
        public Quatd HeadRotation;
        public bool LeftGrip, RightGrip;
        public double RightStickX;                    // surowa oś, martwą strefę liczy silnik ruchu
    }

    public interface IMotorEvents
    {
        void Buzz(int hand, double strength, int ms); // hand: 0 lewa, 1 prawa, 2 obie
        void HandTap(int hand, string material, double speed, Vec3d at);
        void HandNoise(double speed, Vec3d at);
        void Trampoline();
        void Recovered(Vec3d to);
    }

    /// <summary>
    /// Ruch gracza z core/player.js: dłoń na powierzchni jest zakotwiczona, a ciało przesuwa się przeciwnie do ruchu dłoni.
    /// Chwytanie piłek nie jest tu jeszcze przeniesione (docs/quest3/PARITY.csv).
    /// </summary>
    public sealed class PlayerMotor
    {
        public const double Radius = 0.35, Stance = 0.35, JumpMult = 1.1, MaxJumpSpeed = 7.5, ArmScale = 1.55, ShoulderDrop = 0.25, HeadRadius = 0.18, HandRadius = 0.08;
        public const double SlideCrouch = 0.4, SlideMinSpeed = 2.2, SlideStopSpeed = 0.7, SlideBoost = 1.1, SlidePaddle = 0.25, MinJumpSpeed = 0.3, SlideSpeed = 1.6, WallHoldRate = 9, WallSlip = 1.2;
        public const double FrictionIdle = 0.15, FrictionRun = 0.93, MomentumTime = 0.15, RunMinSpeed = 0.7, HandDeadzone = 0.006;
        public const double HeadTurnMax = Math.PI / 2, HeadTurnSmooth = 14, HeadStickDeadzone = 0.12, FixedDt = 1.0 / 90, Gravity = -9.81, TrampolineSpeed = 11;
        public const double BoostMult = 3, FlySpeed = 7;
        const int VelHistory = 3, MaxSubSteps = 10;
        static readonly double Damping = Math.Pow(1 - 0.01, FixedDt);   // domyślne linearDamping z cannon-es

        public MotorLevel Level;
        public readonly IMotorEvents Events;

        // Opcje: ustawienia gracza i menu moderatora (uprawnienia sprawdza wywołujący)
        public bool Held;                             // scenka albo odliczanie: ciało stoi, głowa i dłonie działają
        public bool GlideEnabled = true, SnapTurn, Boost, Fly, NoClip, ExternalMove;
        public double Size = 1, PersonalSpeed = 1;

        public Vec3d Position = new Vec3d(0, 2, 0), Velocity, RigPosition;
        public Quatd RigRotation = Quatd.Identity;
        public bool Grounded { get; private set; }
        public bool Sliding { get; private set; }
        public double Lift { get; private set; }
        public double HeadYaw { get; private set; }
        public Vec3d HandPosition(int i) => hands[i];
        public bool Touching(int i) => wasTouch[i];
        /// <summary>Dłoń trzymająca linę albo -1.</summary>
        public int RopeHand { get; private set; } = -1;
        public void ReleaseRope() { rope = null; RopeHand = -1; }

        readonly Recover recover = new Recover();
        readonly Vec3d[] hands = new Vec3d[2], prevLocal = new Vec3d[2], anchorVel = new Vec3d[2];
        readonly bool[] anchored = new bool[2], anchorWall = new bool[2], wasTouch = new bool[2];
        readonly double[] lastSpeed = new double[2], lastScrape = new double[2];
        readonly Vec3d[] history = new Vec3d[VelHistory];
        int historyCount;
        bool wasAnchored, handPushing, stepped;
        double lastDt = 1.0 / 72, slideAir, slideBuzz, standRef, simTime, rigScale = 1, lastPushTime = -10, lastTrampTime = -10, accumulator, baseYaw;
        Rope rope; double ropeAt; Vec3d ropeGrip, rigBase; readonly bool[] gripWas = new bool[2];
        DiveState dive = DiveState.New();
        MotorInput input;
        double nx, ny, nz, depth;                      // wynik ostatniego SphereVsBox

        public PlayerMotor(MotorLevel level, IMotorEvents events = null) { Level = level; Events = events; }

        double CapMul => (Boost ? BoostMult : 1) * Math.Max(1, Size) * PersonalSpeed;

        public void Teleport(Vec3d to)
        {
            Position = to; Velocity = Vec3d.Zero; ReleaseRope();
            recover.Invalidate();
            prevLocal[0] = prevLocal[1] = Vec3d.Zero;
        }
        /// <summary>Przesunięcie razem z ruchomą platformą.</summary>
        public void Carry(Vec3d d) => Position += d;
        public double SeatBodyY(double eyeY) => eyeY - input.Head.Y * Size + Radius + Stance * Size - Lift;
        public void TurnRig(double delta) { if (JsMath.Fin(delta)) baseYaw = JsMath.WrapAngle(baseYaw + delta); }
        public void ResetYaw() => baseYaw = 0;
        /// <summary>Obraca platformę tak, żeby gracz patrzył w kierunku target (0 = -Z).</summary>
        public void FaceWorldYaw(double target)
        {
            var d = LookDirection();
            baseYaw = JsMath.WrapAngle(baseYaw + target - Math.Atan2(-d.X, -d.Z));
        }
        Vec3d LookDirection() => (RigRotation * input.HeadRotation).Rotate(new Vec3d(0, 0, -1));
        Vec3d ToWorld(Vec3d local) => RigPosition + RigRotation.Rotate(local * rigScale);

        public void Update(double dt, double time, in MotorInput sample)
        {
            input = sample; simTime = time; lastDt = Math.Min(dt, 0.05); if (Held) { Velocity = Vec3d.Zero; ReleaseRope(); historyCount = 0; wasAnchored = false; } else
            accumulator += dt;
            for (int n = 0; accumulator >= FixedDt && n < MaxSubSteps; n++) { FixedStep(); accumulator -= FixedDt; }
            accumulator %= FixedDt;

            if (Fly)
            {
                double dir = input.RightGrip ? 1 : input.LeftGrip ? -1 : 0;
                Velocity = dir == 0 ? Vec3d.Zero : LookDirection() * (dir * FlySpeed * CapMul);
            }
            if (stepped) { handPushing = false; stepped = false; }
            KeepInBounds();

            if (input.Presenting)
            {
                PlaceHand(0, input.LeftHand); PlaceHand(1, input.RightHand);
                HoldRope(0, input.LeftGrip); HoldRope(1, input.RightGrip); ClimbRope();
                if (Held) { prevLocal[0] = input.LeftHand; prevLocal[1] = input.RightHand; anchored[0] = anchored[1] = false; } else { MoveHand(0, input.LeftHand, dt); MoveHand(1, input.RightHand, dt); }
                if (Fly) { anchored[0] = anchored[1] = false; historyCount = 0; wasAnchored = false; }
                else ApplyAnchors();
            }

            double stick = ReadStick();
            if (SnapTurn) HeadYaw = stick * HeadTurnMax;
            else HeadYaw += (stick * HeadTurnMax - HeadYaw) * Math.Min(1, lastDt * HeadTurnSmooth);
            if (Math.Abs(HeadYaw) < 1e-4) HeadYaw = 0;
            RigRotation = Quatd.AroundY(baseYaw - HeadYaw); rigScale = Size;   // dłonie używają skali platformy z poprzedniej klatki, jak w oryginale
            var head = RigRotation.Rotate(input.Head * Size);
            Lift += (BodyLogic.LiftFor(standRef) - Lift) * Math.Min(1, (lastDt == 0 ? 0.016 : lastDt) * 2);
            rigBase = Position; RigPosition = new Vec3d(Position.X - head.X, Position.Y - Radius - Stance * Size + Lift, Position.Z - head.Z);
        }

        double ReadStick()
        {
            double v = input.Presenting ? input.RightStickX : 0;
            if (Math.Abs(v) < HeadStickDeadzone) return 0;
            double k = JsMath.Clamp((v - Math.Sign(v) * HeadStickDeadzone) / (1 - HeadStickDeadzone), -1, 1);
            return SnapTurn ? Math.Sign(k) * JsMath.Round(Math.Abs(k) * 3) / 3 : k;
        }

        void KeepInBounds()
        {
            var b = Level.Bounds;
            if (Position.X < b.Min.X) { Position.X = b.Min.X; Velocity.X = 0; }
            if (Position.X > b.Max.X) { Position.X = b.Max.X; Velocity.X = 0; }
            if (Position.Z < b.Min.Z) { Position.Z = b.Min.Z; Velocity.Z = 0; }
            if (Position.Z > b.Max.Z) { Position.Z = b.Max.Z; Velocity.Z = 0; }
            if (Position.Y < Level.FloorY) { Position.Y = Level.FloorY; if (Velocity.Y < 0) Velocity.Y = 0; }
            if (Position.Y > b.Max.Y) { Position.Y = b.Max.Y; if (Velocity.Y > 0) Velocity.Y = 0; }
        }

        // ---------- stały krok fizyki (1/90 s) ----------
        void FixedStep()
        {
            Velocity *= Damping;
            Velocity.Y += (Gravity - Level.ExtraGravity) * FixedDt;
            Position += Velocity * FixedDt;
            foreach (var r in Level.Ropes) if (r != rope) r.Swing(FixedDt, -Gravity);
            if (rope != null) HangOnRope();
            stepped = true;

            var obstacles = Level.Obstacles;
            bool unresolved = false;
            for (int pass = 0; pass < 3 && !NoClip; pass++)
            {
                bool any = false;
                for (int i = 0; i < obstacles.Count; i++) if (SphereVsBox(Position.X, Position.Y, Position.Z, Radius, obstacles[i].Box)) { PushOut(); any = true; }
                if (!any) break;
                if (pass == 2) unresolved = true;
            }
            if (input.Presenting && !NoClip)
            {
                double headY = input.Head.Y * Size - Radius - Stance * Size + Lift;
                if (headY > 0.1) for (int i = 0; i < obstacles.Count; i++) if (SphereVsBox(Position.X, Position.Y + headY, Position.Z, HeadRadius * Size, obstacles[i].Box)) PushOut();
            }
            Grounded = false;
            for (int i = 0; i < obstacles.Count; i++) if (SphereVsBox(Position.X, Position.Y, Position.Z, Radius + 0.03, obstacles[i].Box) && ny > 0.5) { Grounded = true; break; }
            if (recover.Step(Level.Generation, Position, unresolved, Grounded, NoClip || Fly || rope != null, FixedDt, out var safe))
            {
                Position = safe; Velocity = Vec3d.Zero;
                Events?.Buzz(2, 0.4, 60); Events?.Recovered(safe);
            }
            UpdateSlide();
            if (Sliding)
            {
                double sp = Velocity.HorizontalLength;
                if (sp > 1e-6) { double k = DiveState.SlideSpeed(sp, FixedDt) / sp; Velocity.X *= k; Velocity.Z *= k; }
                Velocity.Y = DiveState.SlideVy(Velocity.Y);
            }
            else if (Grounded && rope == null && !ExternalMove && !handPushing) ApplyFriction();
            LimitSpeed();
        }

        void ApplyFriction()
        {
            bool running = simTime - lastPushTime < MomentumTime;
            bool glide = !running && input.Presenting && GlideEnabled && !Level.NoGlide && !Level.NoSlide && !Fly && GlideLogic.IsUpright(input.Head.Y, standRef);
            double k = running ? FrictionRun : glide ? GlideLogic.K(FixedDt) : FrictionIdle;
            Velocity.X *= k; Velocity.Z *= k;
            if (glide) { if (Velocity.HorizontalLength < GlideLogic.StopV) Velocity.X = Velocity.Z = 0; }
            else if (!running) { if (Math.Abs(Velocity.X) < 0.08) Velocity.X = 0; if (Math.Abs(Velocity.Z) < 0.08) Velocity.Z = 0; }
        }

        void LimitSpeed()
        {
            double cm = CapMul, maxUp = Level.MaxUp * cm;
            if (Velocity.Y > maxUp && simTime - lastTrampTime > 0.5) Velocity.Y = maxUp;
            if (Level.MaxSpeedXZ > 0)
            {
                double h = Velocity.HorizontalLength, m = Level.MaxSpeedXZ * cm;
                if (h > m) { Velocity.X *= m / h; Velocity.Z *= m / h; }
            }
            double maxV = 11 * cm, s = Velocity.Length;
            if (s > maxV) Velocity *= maxV / s;
        }

        void UpdateSlide()
        {
            if (!input.Presenting || rope != null || Fly || Level.NoSlide) { Sliding = false; dive = DiveState.New(); return; }
            double head = input.Head.Y;
            standRef = Math.Max(standRef - 0.03 / 90, head);
            bool low = head < standRef - SlideCrouch;
            double sp = Velocity.HorizontalLength;
            bool dived = dive.Step(Grounded, low, Velocity.X, Velocity.Z, FixedDt, out double dx, out double dz);
            if (!Sliding)
            {
                if (dived) { Sliding = true; slideAir = 0; Velocity.X = dx; Velocity.Z = dz; Events?.Buzz(2, 0.6, 160); }
                else if (Grounded && low && sp > SlideMinSpeed)
                {
                    Sliding = true; slideAir = 0;
                    double k = Math.Min(SlideBoost, MaxJumpSpeed * 1.1 / sp);
                    Velocity.X *= k; Velocity.Z *= k;
                    Events?.Buzz(2, 0.5, 120);
                }
                return;
            }
            slideAir = Grounded ? 0 : slideAir + FixedDt;
            if (head > standRef - SlideCrouch + 0.12 || sp < SlideStopSpeed || slideAir > 0.2) Sliding = false;
            else if (simTime - slideBuzz > 0.15) { slideBuzz = simTime; Events?.Buzz(2, 0.12 + Math.Min(0.3, sp * 0.04), 60); }
        }

        bool SphereVsBox(double px, double py, double pz, double r, in Box b)
        {
            double dx = px - JsMath.Clamp(px, b.Min.X, b.Max.X), dy = py - JsMath.Clamp(py, b.Min.Y, b.Max.Y), dz = pz - JsMath.Clamp(pz, b.Min.Z, b.Max.Z);
            double d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= r * r - 1e-6) return false;
            if (d2 > 1e-12) { double d = Math.Sqrt(d2); nx = dx / d; ny = dy / d; nz = dz / d; depth = r - d; return true; }
            int side = NearestSide(new Vec3d(px, py, pz), b, 0, out double near);
            nx = side == 0 ? -1 : side == 1 ? 1 : 0; ny = side == 2 ? -1 : side == 3 ? 1 : 0; nz = side == 4 ? -1 : side == 5 ? 1 : 0;
            depth = near + r;
            return true;
        }
        // Najbliższa ściana bryły powiększonej o r: 0 -X, 1 +X, 2 -Y, 3 +Y, 4 -Z, 5 +Z (przy remisie pierwsza)
        static int NearestSide(Vec3d p, in Box b, double r, out double near)
        {
            int side = 0; near = p.X - (b.Min.X - r);
            double d = b.Max.X + r - p.X; if (d < near) { near = d; side = 1; }
            d = p.Y - (b.Min.Y - r); if (d < near) { near = d; side = 2; }
            d = b.Max.Y + r - p.Y; if (d < near) { near = d; side = 3; }
            d = p.Z - (b.Min.Z - r); if (d < near) { near = d; side = 4; }
            d = b.Max.Z + r - p.Z; if (d < near) { near = d; side = 5; }
            return side;
        }
        void PushOut()
        {
            Position.X += nx * depth; Position.Y += ny * depth; Position.Z += nz * depth;
            double vn = Velocity.X * nx + Velocity.Y * ny + Velocity.Z * nz;
            if (vn < 0) { Velocity.X -= vn * nx; Velocity.Y -= vn * ny; Velocity.Z -= vn * nz; }
        }

        // ---------- dłonie ----------
        void PlaceHand(int i, Vec3d local)
        {
            var shoulder = ToWorld(input.Head); shoulder.Y -= ShoulderDrop;
            var h = (ToWorld(local) - shoulder) * ArmScale + shoulder;
            const double r = HandRadius;
            if (!NoClip) for (int k = 0; k < Level.Obstacles.Count; k++)
            {
                var b = Level.Obstacles[k].Box;
                if (!(h.X > b.Min.X - r && h.X < b.Max.X + r && h.Y > b.Min.Y - r && h.Y < b.Max.Y + r && h.Z > b.Min.Z - r && h.Z < b.Max.Z + r)) continue;
                switch (NearestSide(h, b, r, out _))
                {
                    case 0: h.X = b.Min.X - r; break;
                    case 1: h.X = b.Max.X + r; break;
                    case 2: h.Y = b.Min.Y - r; break;
                    case 3: h.Y = b.Max.Y + r; break;
                    case 4: h.Z = b.Min.Z - r; break;
                    default: h.Z = b.Max.Z + r; break;
                }
            }
            hands[i] = h;
        }

        void MoveHand(int i, Vec3d current, double dt)
        {
            var prev = prevLocal[i]; var hw = hands[i];
            bool hasPrev = prev.LengthSq > 0, touching = false;
            double step = Math.Max(dt, 1.0 / 120), speed = hasPrev ? Vec3d.Distance(current, prev) / step : 0;
            string material = null;
            if (rope != null) anchored[i] = false;
            else if (hasPrev)
            {
                bool ground = false, wall = false; double grip = 1;
                if (hw.Y <= 0.1) ground = true;
                else
                {
                    Obstacle best = null; double bestGrip = -1;
                    for (int k = 0; k < Level.Obstacles.Count; k++) { var o = Level.Obstacles[k]; if (o.Grip > bestGrip && o.Box.DistanceTo(hw) <= 0.3) { best = o; bestGrip = o.Grip; } }
                    if (best != null)
                    {
                        double above = hw.Y - best.Box.Max.Y;
                        if (hw.Y >= best.Box.Max.Y - 0.06) ground = above <= 0.12; else wall = true;
                        grip = bestGrip; material = best.Material;
                    }
                }
                for (int k = 0; k < Level.Trampolines.Count; k++)
                {
                    if (Level.Trampolines[k].DistanceTo(hw) > 0.25) continue;
                    Velocity.Y = TrampolineSpeed; ground = wall = false; historyCount = 0; wasAnchored = false;
                    if (simTime - lastTrampTime > 0.6) { lastTrampTime = simTime; Events?.Trampoline(); Events?.Buzz(2, 0.5, 90); }
                    break;
                }
                touching = ground || wall;
                var delta = current - prev; double dl = delta.Length;
                anchored[i] = touching && dl > HandDeadzone;
                if (anchored[i])
                {
                    var dw = RigRotation.Rotate(delta * ((dl - HandDeadzone) / dl * ArmScale * Size));
                    double cap = 0.32 * Size, len = dw.Length; if (len > cap) dw *= cap / len;   // ochrona przed skokiem śledzenia
                    double k = grip * Level.MoveScale * (Boost ? BoostMult : 1) * PersonalSpeed;
                    var v = dw * (-k / step);
                    if (ground && Grounded && v.Y < 0) v.Y = 0;
                    if (wall && grip < 1) v.Y -= (1 - grip) * SlideSpeed;
                    anchorVel[i] = v; anchorWall[i] = wall; handPushing = true;
                    if (dl / step > RunMinSpeed) lastPushTime = simTime;
                }
            }
            double loud = Math.Max(speed, lastSpeed[i]);
            if (touching && !wasTouch[i])
            {
                Events?.HandTap(i, material, loud, hw);
                Events?.Buzz(i, 0.12 + Math.Min(0.6, loud * 0.15), 30);
                Events?.HandNoise(loud, hw);
            }
            else if (touching && speed > 2.0 && simTime - lastScrape[i] > 0.25) { lastScrape[i] = simTime; Events?.HandNoise(speed * 0.7, hw); }
            wasTouch[i] = touching; lastSpeed[i] = speed; prevLocal[i] = current;
        }

        // ---------- liny ----------
        void HoldRope(int i, bool grip)
        {
            bool start = grip && !gripWas[i]; gripWas[i] = grip; if (!grip && RopeHand == i) ReleaseRope(); if (!start || Fly) return;
            foreach (var r in Level.Ropes) if (r.Hold(hands[i]) is double at) { rope = r; ropeAt = at; RopeHand = i; ropeGrip = hands[i] - rigBase; Events?.Buzz(i, 0.4, 60); return; }
        }
        /// <summary>Dłoń zostaje na linie, a przesuwa się ciało: ciągnięcie w dół podciąga gracza, ruch w bok rozbujuje linę.</summary>
        void ClimbRope()
        {
            if (rope == null) return; var o = hands[RopeHand] - rigBase; var d = o - ropeGrip; ropeGrip = o; if (d.Length > 0.32 * Size) return;   // skok śledzenia
            Position -= d; Velocity.X -= d.X * Rope.Pump; Velocity.Z -= d.Z * Rope.Pump;
        }
        void HangOnRope()
        {
            var r = Position + ropeGrip - rope.Anchor; double d = r.Length; if (d < 1e-6) return; var n = r * (1 / d); Position += n * (ropeAt - d); Velocity -= n * Vec3d.Dot(Velocity, n); rope.Follow(rope.Anchor + n * ropeAt, Velocity);
        }

        void ApplyAnchors()
        {
            if (rope != null) { historyCount = 0; wasAnchored = false; return; }
            int count = (anchored[0] ? 1 : 0) + (anchored[1] ? 1 : 0);
            if (count > 0)
            {
                var avg = Vec3d.Zero;
                for (int i = 0; i < 2; i++) if (anchored[i]) avg += anchorVel[i];
                avg *= 1.0 / count;
                if (Sliding)
                {
                    Velocity.X += avg.X * SlidePaddle * lastDt * 10; Velocity.Z += avg.Z * SlidePaddle * lastDt * 10;
                    historyCount = 0; wasAnchored = false;
                    return;
                }
                if ((!anchored[0] || anchorWall[0]) && (!anchored[1] || anchorWall[1]))
                {
                    double k = 1 - Math.Exp(-WallHoldRate * lastDt);
                    Velocity = new Vec3d(Velocity.X + (avg.X - Velocity.X) * k, Velocity.Y + (avg.Y - WallSlip - Velocity.Y) * k, Velocity.Z + (avg.Z - Velocity.Z) * k);
                }
                else Velocity = avg;
                if (historyCount == VelHistory) { history[0] = history[1]; history[1] = history[2]; historyCount--; }
                history[historyCount++] = Velocity;
                wasAnchored = true;
            }
            else if (wasAnchored)
            {
                var o = Vec3d.Zero;
                for (int i = 0; i < historyCount; i++) o += history[i];
                if (historyCount > 0) o *= JumpMult / historyCount;
                double sp = o.Length, max = MaxJumpSpeed * Level.MoveScale * CapMul;
                if (sp > MinJumpSpeed) Velocity = sp > max ? o * (max / sp) : o;
                historyCount = 0; wasAnchored = false;
            }
        }
    }
}
