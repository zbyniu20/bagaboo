using BagaBoo.Core;
using BagaBoo.Core.Player;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Gracz: próbki śledzenia trafiają do rdzenia ruchu, a wynik ustawia platformę XR i goryla. Kamerę w goglach prowadzi silnik, z najświeższą pozą głowy.</summary>
    public sealed partial class PlayerRig : XROrigin3D, IMotorEvents
    {
        static readonly StringName TorchPos = "baga_torch_pos", TorchDir = "baga_torch_dir", TorchColor = "baga_torch_color", Ambient = "baga_ambient";
        public PlayerMotor Motor { get; private set; }
        public XRCamera3D Eyes { get; private set; }
        public GorillaView Body { get; private set; }
        public RigSample Sample { get; private set; }
        public IRigInput Input; public bool TorchOn, Frozen; public float TorchPower = 1; public bool InHeadset;
        Sounds sounds; Color ambient = Colors.White, ambientTarget = Colors.White; double time;

        public static PlayerRig Create(Materials mats, IRigInput input, bool headset, Sounds sounds, Color fur)
        {
            var rig = new PlayerRig { Name = "Player", Input = input, InHeadset = headset, sounds = sounds }; rig.Motor = new PlayerMotor(new MotorLevel(), rig);
            rig.Eyes = new XRCamera3D { Name = "Eyes", Near = .06f, Far = 260, Fov = 80, CullMask = 0xFFFFFu & ~Layers.OwnHead, Current = true }; rig.AddChild(rig.Eyes);
            rig.Body = GorillaView.Create(mats, fur, true); rig.Body.TopLevel = true; rig.AddChild(rig.Body); return rig;
        }
        public void Enter(MotorLevel level, Vec3d spawn, Color light)
        {
            Motor.Level = level; level.Generation++; Motor.ResetYaw(); Motor.Teleport(spawn); Motor.FaceWorldYaw(0); ambientTarget = ambient = light; Step(0.0001f);
        }
        public void MoveTo(Vec3d to) { Motor.Teleport(to); Step(0.0001f); }
        public void SetAmbient(Color c) => ambientTarget = c;
        /// <summary>Głowa w świecie według próbki z tej klatki.</summary>
        public Vector3 HeadAt { get; private set; }
        public Quaternion HeadFacing { get; private set; } = Quaternion.Identity;
        public Vector3 Forward => HeadFacing * Vector3.Forward;

        public void Step(float dt)
        {
            Sample = Input.Read(); var s = Sample; time += dt; float size = (float)Motor.Size;
            Motor.Held = Frozen; Motor.Update(dt, time, new MotorInput { Presenting = s.Presenting, Head = s.Head.ToCore(), HeadRotation = s.HeadRotation.ToCore(), LeftHand = s.Left.Position.ToCore(), RightHand = s.Right.Position.ToCore(), LeftGrip = s.Left.Grip > .6f, RightGrip = s.Right.Grip > .6f, RightStickX = s.Right.Stick.X });
            WorldScale = size; var rot = Motor.RigRotation.ToGodot().Normalized(); GlobalTransform = new Transform3D(new Basis(rot), Motor.RigPosition.ToGodot()); HeadAt = GlobalPosition + rot * (s.Head * size); HeadFacing = (rot * s.HeadRotation).Normalized();
            if (!InHeadset) Eyes.Transform = new Transform3D(new Basis(s.HeadRotation), s.Head * size);
            Body.Pose(HeadAt, HeadFacing, size, Hand(0), Hand(1), dt);
            ambient = ambient.Lerp(ambientTarget, Mathf.Min(1, dt * 3)); var a = ambient.Linear(); RenderingServer.GlobalShaderParameterSet(Ambient, new Vector4(a.R, a.G, a.B, 1)); Torch();
        }
        /// <summary>Dłoń z kontrolera: na powierzchni zostaje tam, gdzie zakotwiczył ją silnik ruchu.</summary>
        public HandPose Hand(int i)
        {
            var h = Sample.Hand(i); var p = Sample.Presenting ? Motor.HandPosition(i).ToGodot() : GlobalPosition + GlobalBasis * (h.Position * (float)Motor.Size);
            return new HandPose { Position = p, Rotation = (GlobalBasis.GetRotationQuaternion() * h.Rotation * Convert.Turn(35, 0, i == 0 ? 6 : -6)).Normalized(), Trigger = h.Trigger, Grip = h.Grip, Thumb = h.Trigger * .5f };
        }
        public (Vector3 from, Vector3 dir) Laser(int i) { var h = Sample.Hand(i); return (Hand(i).Position, GlobalBasis.GetRotationQuaternion() * h.Aim * Vector3.Forward); }
        void Torch()
        {
            var f = Forward; RenderingServer.GlobalShaderParameterSet(TorchPos, new Vector4(HeadAt.X, HeadAt.Y - .05f, HeadAt.Z, 16)); RenderingServer.GlobalShaderParameterSet(TorchDir, new Vector4(f.X, f.Y, f.Z, .80f));
            RenderingServer.GlobalShaderParameterSet(TorchColor, TorchOn ? new Vector4(1f, .93f, .80f, 1.5f * TorchPower) : Vector4.Zero);
        }
        public void Buzz(int hand, double strength, int ms) => Input.Buzz(hand, (float)strength, ms / 1000f);
        public void HandTap(int hand, string material, double speed, Vec3d at) => sounds.Tap(material, (float)speed, at.ToGodot());
        public void HandNoise(double speed, Vec3d at) { }
        public void Trampoline() { sounds.Play("boing", HeadAt, .8f); Buzz(2, .8, 90); }
        public void Recovered(Vec3d to) { }
    }
    public static class Layers { public const uint World = 1, OwnHead = 2; }   // własna głowa: widoczna tylko w lustrach
}
