using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.XR;
using UnityEngine.InputSystem.XR.Haptics;

namespace BagaBoo.Game
{
    public struct HandSample { public bool Tracked, PrimaryDown, SecondaryDown, MenuDown; public Vector3 Position; public Quaternion Rotation; public float Trigger, Grip; public Vector2 Stick; }
    public struct RigSample { public bool Presenting; public Vector3 Head; public Quaternion HeadRotation; public HandSample Left, Right; public HandSample Hand(int i) => i == 0 ? Left : Right; }

    /// <summary>Źródło próbek śledzenia. Testy podają własne próbki do tego samego kodu gry.</summary>
    public interface IRigInput { RigSample Read(); void Buzz(int hand, float strength, float seconds); }

    /// <summary>Gogle i kontrolery przez Input System (OpenXR, Touch Plus). Po utracie śledzenia dłoń zostaje w ostatnim dobrym miejscu.</summary>
    public sealed class XrInput : IRigInput
    {
        sealed class Hand
        {
            readonly InputAction pos, rot, state, trigger, grip, stick, primary, secondary, menu; readonly string usage; HandSample last;
            public Hand(InputActionMap m, string usage)
            {
                this.usage = usage; string p = "<XRController>{" + usage + "}/";
                InputAction A(string n, InputActionType t, params string[] paths) { var a = m.AddAction(usage + n, t); foreach (var x in paths) a.AddBinding(p + x); return a; }
                pos = A("Pos", InputActionType.PassThrough, "devicePosition"); rot = A("Rot", InputActionType.PassThrough, "deviceRotation"); state = A("State", InputActionType.PassThrough, "trackingState");
                trigger = A("Trigger", InputActionType.PassThrough, "trigger"); grip = A("Grip", InputActionType.PassThrough, "grip"); stick = A("Stick", InputActionType.PassThrough, "primary2DAxis", "thumbstick");
                primary = A("Primary", InputActionType.Button, "primaryButton"); secondary = A("Secondary", InputActionType.Button, "secondaryButton"); menu = A("Menu", InputActionType.Button, "menuButton", "menu");
                last.Rotation = Quaternion.identity; last.Position = new Vector3(usage == "LeftHand" ? -.25f : .25f, 1.0f, .3f);
            }
            public HandSample Read()
            {
                int s = state.ReadValue<int>(); last.Tracked = (s & 3) == 3;
                if (last.Tracked) { last.Position = pos.ReadValue<Vector3>(); last.Rotation = rot.ReadValue<Quaternion>(); }
                last.Trigger = trigger.ReadValue<float>(); last.Grip = grip.ReadValue<float>(); last.Stick = stick.ReadValue<Vector2>();
                last.PrimaryDown = primary.WasPressedThisFrame(); last.SecondaryDown = secondary.WasPressedThisFrame(); last.MenuDown = menu.WasPressedThisFrame(); return last;
            }
            public void Buzz(float strength, float seconds) { if (InputSystem.GetDevice<XRController>(usage == "LeftHand" ? CommonUsages.LeftHand : CommonUsages.RightHand) is XRControllerWithRumble r) r.SendImpulse(Mathf.Clamp01(strength), seconds); }
        }
        readonly InputActionMap map = new InputActionMap("BagaBoo"); readonly InputAction headPos, headRot, headState; readonly Hand left, right; Vector3 lastHead = new Vector3(0, 1.4f, 0); Quaternion lastRot = Quaternion.identity;
        public XrInput()
        {
            headPos = map.AddAction("HeadPos", InputActionType.PassThrough, "<XRHMD>/centerEyePosition"); headRot = map.AddAction("HeadRot", InputActionType.PassThrough, "<XRHMD>/centerEyeRotation"); headState = map.AddAction("HeadState", InputActionType.PassThrough, "<XRHMD>/trackingState");
            left = new Hand(map, "LeftHand"); right = new Hand(map, "RightHand"); map.Enable();
        }
        public RigSample Read()
        {
            bool on = InputSystem.GetDevice<XRHMD>() != null; if (on && (headState.ReadValue<int>() & 3) == 3) { lastHead = headPos.ReadValue<Vector3>(); lastRot = headRot.ReadValue<Quaternion>(); }
            return new RigSample { Presenting = on, Head = lastHead, HeadRotation = lastRot, Left = left.Read(), Right = right.Read() };
        }
        public void Buzz(int hand, float strength, float seconds) { if (hand != 1) left.Buzz(strength, seconds); if (hand != 0) right.Buzz(strength, seconds); }
    }
}
