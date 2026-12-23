using BagaBoo.Core;
using BagaBoo.Core.Player;
using UnityEngine;

namespace BagaBoo.Game
{
    /// <summary>Gracz: próbki śledzenia trafiają do rdzenia ruchu, a wynik ustawia platformę, kamerę i goryla.</summary>
    public sealed class PlayerRig : MonoBehaviour, IMotorEvents
    {
        public PlayerMotor Motor { get; private set; }
        public Camera Eyes { get; private set; }
        public GorillaView Body { get; private set; }
        public RigSample Sample { get; private set; }
        public IRigInput Input; public bool TorchOn, Frozen; public float TorchPower = 1;
        static readonly int TorchPos = Shader.PropertyToID("_BagaTorchPos"), TorchDir = Shader.PropertyToID("_BagaTorchDir"), TorchColor = Shader.PropertyToID("_BagaTorchColor"), Ambient = Shader.PropertyToID("_BagaAmbient");
        Sounds sounds; Color ambient = Color.white, ambientTarget = Color.white;

        public static PlayerRig Create(Materials mats, IRigInput input, Sounds sounds, Color fur)
        {
            var rig = new GameObject("Player").AddComponent<PlayerRig>(); rig.Input = input; rig.sounds = sounds; rig.Motor = new PlayerMotor(new MotorLevel(), rig);
            var cam = new GameObject("Eyes") { tag = "MainCamera" }; cam.transform.SetParent(rig.transform, false); rig.Eyes = cam.AddComponent<Camera>(); cam.AddComponent<AudioListener>();
            rig.Eyes.nearClipPlane = .06f; rig.Eyes.farClipPlane = 260; rig.Eyes.clearFlags = CameraClearFlags.SolidColor; rig.Eyes.cullingMask = ~(1 << Layers.OwnHead); rig.Eyes.allowHDR = false;
            rig.Body = GorillaView.Create(mats, fur, true); return rig;
        }
        public void Enter(MotorLevel level, Vec3d spawn, Color light)
        {
            Motor.Level = level; level.Generation++; Motor.ResetYaw(); Motor.Teleport(spawn); Motor.FaceWorldYaw(0); ambientTarget = ambient = light; Step(0.0001f);
        }
        public void Teleport(Vec3d to) { Motor.Teleport(to); Step(0.0001f); }
        public void SetAmbient(Color c) => ambientTarget = c;
        void OnEnable() => Application.onBeforeRender += Late;
        void OnDisable() => Application.onBeforeRender -= Late;
        public void Step(float dt)
        {
            Sample = Input.Read(); var s = Sample;
            if (!Frozen) Motor.Update(dt, Time.timeAsDouble, new MotorInput { Presenting = s.Presenting, Head = s.Head.ToCore(), HeadRotation = s.HeadRotation.ToCore(), LeftHand = s.Left.Position.ToCore(), RightHand = s.Right.Position.ToCore(), LeftGrip = s.Left.Grip > .6f, RightGrip = s.Right.Grip > .6f, RightStickX = s.Right.Stick.x });
            transform.SetPositionAndRotation(Motor.RigPosition.ToUnity(), Motor.RigRotation.ToUnity()); transform.localScale = Vector3.one * (float)Motor.Size; Eyes.transform.localPosition = s.Head; Eyes.transform.localRotation = s.HeadRotation;
            Body.transform.localScale = transform.localScale; Body.Pose(Eyes.transform.position, Eyes.transform.rotation, Hand(0), Hand(1), dt);
            ambient = Color.Lerp(ambient, ambientTarget, Mathf.Min(1, dt * 3)); Shader.SetGlobalVector(Ambient, ambient.linear); Torch();
        }
        /// <summary>Dłoń z kontrolera: na powierzchni zostaje tam, gdzie zakotwiczył ją silnik ruchu.</summary>
        public HandPose Hand(int i)
        {
            var h = Sample.Hand(i); var p = Sample.Presenting ? Motor.HandPosition(i).ToUnity() : transform.TransformPoint(h.Position);
            return new HandPose { Position = p, Rotation = transform.rotation * h.Rotation * Quaternion.Euler(35, 0, i == 0 ? 6 : -6), Trigger = h.Trigger, Grip = h.Grip, Thumb = h.Trigger * .5f };
        }
        public Ray Laser(int i) { var h = Sample.Hand(i); return new Ray(Hand(i).Position, transform.rotation * h.Rotation * Quaternion.Euler(20, 0, 0) * Vector3.forward); }
        void Torch()
        {
            var t = Eyes.transform; Shader.SetGlobalVector(TorchPos, new Vector4(t.position.x, t.position.y - .05f, t.position.z, 16)); var d = t.forward; Shader.SetGlobalVector(TorchDir, new Vector4(d.x, d.y, d.z, .80f)); Shader.SetGlobalVector(TorchColor, TorchOn ? new Vector4(1f, .93f, .80f, 1.5f * TorchPower) : Vector4.zero);
        }
        void Late() { if (Input == null || !Sample.Presenting) return; var s = Input.Read(); Eyes.transform.localPosition = s.Head; Eyes.transform.localRotation = s.HeadRotation; }   // świeższa głowa tuż przed rysowaniem

        public void Buzz(int hand, double strength, int ms) => Input.Buzz(hand, (float)strength, ms / 1000f);
        public void HandTap(int hand, string material, double speed, Vec3d at) => sounds.Tap(material, (float)speed, at.ToUnity());
        public void HandNoise(double speed, Vec3d at) { }
        public void Trampoline() { sounds.Play("boing", Eyes.transform.position, .8f); Buzz(2, .8, 90); }
        public void Recovered(Vec3d to) { }
    }
}
