using Godot;

namespace BagaBoo.Game
{
    public struct HandSample { public bool Tracked, PrimaryDown, SecondaryDown, MenuDown, Secondary; public Vector3 Position; public Quaternion Rotation, Aim; public Vector3 AimFrom; public float Trigger, Grip; public Vector2 Stick; }
    public struct RigSample { public bool Presenting; public Vector3 Head; public Quaternion HeadRotation; public HandSample Left, Right; public HandSample Hand(int i) => i == 0 ? Left : Right; }

    /// <summary>Źródło próbek śledzenia. Testy podają własne próbki do tego samego kodu gry.</summary>
    public interface IRigInput { RigSample Read(); void Buzz(int hand, float strength, float seconds); }

#pragma warning disable CS0618   // jedyny sposób odczytu przycisków z trackera w C#
    /// <summary>Gogle i kontrolery przez OpenXR. Po utracie śledzenia dłoń zostaje w ostatnim dobrym miejscu.</summary>
    public sealed class XrInput : IRigInput
    {
        static readonly StringName HeadName = "head", Default = "default", GripPose = "grip", AimPose = "aim", Trigger = "trigger", GripName = "grip", Stick = "primary", Ax = "ax_button", By = "by_button", Menu = "menu_button", Haptic = "haptic";
        sealed class Hand
        {
            public readonly StringName Name; HandSample last; bool a, b, m;
            public Hand(string name, float x) { Name = name; last.Rotation = last.Aim = Quaternion.Identity; last.Position = last.AimFrom = new Vector3(x, 1.0f, -.3f); }
            public HandSample Read(float scale)
            {
                if (XRServer.GetTracker(Name) is not XRControllerTracker t) { last.Tracked = last.PrimaryDown = last.SecondaryDown = last.MenuDown = last.Secondary = false; last.Trigger = last.Grip = 0; last.Stick = default; return last; }
                var g = t.GetPose(GripPose); last.Tracked = g != null && g.HasTrackingData; if (last.Tracked) { var x = g.GetAdjustedTransform(); last.Position = x.Origin / scale; last.Rotation = x.Basis.GetRotationQuaternion(); }
                var i = t.GetPose(AimPose); if (i != null && i.HasTrackingData) { var x = i.GetAdjustedTransform(); last.AimFrom = x.Origin / scale; last.Aim = x.Basis.GetRotationQuaternion(); }
                last.Trigger = Num(t, Trigger); last.Grip = Num(t, GripName); var s = t.GetInput(Stick); last.Stick = s.VariantType == Variant.Type.Vector2 ? s.AsVector2() : default;
                last.PrimaryDown = Pressed(t, Ax, ref a); last.SecondaryDown = Pressed(t, By, ref b); last.Secondary = b; last.MenuDown = Pressed(t, Menu, ref m); return last;
            }
            static float Num(XRControllerTracker t, StringName n) { var v = t.GetInput(n); return v.VariantType == Variant.Type.Float ? v.AsSingle() : 0; }
            static bool Pressed(XRControllerTracker t, StringName n, ref bool was) { bool now = t.GetInput(n).AsBool(), down = now && !was; was = now; return down; }
        }
        readonly OpenXRInterface xr; readonly Hand left = new Hand("left_hand", -.25f), right = new Hand("right_hand", .25f); Vector3 head = new Vector3(0, 1.4f, 0); Quaternion headRotation = Quaternion.Identity;
        public XrInput(OpenXRInterface xr) { this.xr = xr; }
        public RigSample Read()
        {
            float scale = (float)XRServer.WorldScale;
            if (XRServer.GetTracker(HeadName) is XRPositionalTracker t && t.GetPose(Default) is { HasTrackingData: true } p) { var x = p.GetAdjustedTransform(); head = x.Origin / scale; headRotation = x.Basis.GetRotationQuaternion(); }
            return new RigSample { Presenting = true, Head = head, HeadRotation = headRotation, Left = left.Read(scale), Right = right.Read(scale) };
        }
        public void Buzz(int hand, float strength, float seconds)
        {
            float s = Mathf.Clamp(strength, 0, 1); if (hand != 1) xr.TriggerHapticPulse(Haptic, left.Name, 0, s, seconds, 0); if (hand != 0) xr.TriggerHapticPulse(Haptic, right.Name, 0, s, seconds, 0);
        }
    }

    /// <summary>Uruchomienie bez gogli (komputer, testy): głowa stoi w miejscu, dłonie są przed nią.</summary>
    public sealed class StillInput : IRigInput
    {
        public RigSample Sample = new RigSample
        {
            Presenting = true, Head = new Vector3(0, 1.4f, 0), HeadRotation = Quaternion.Identity,
            Left = new HandSample { Tracked = true, Position = new Vector3(-.25f, 1.1f, -.35f), Rotation = Quaternion.Identity, Aim = Quaternion.Identity, AimFrom = new Vector3(-.25f, 1.1f, -.35f) },
            Right = new HandSample { Tracked = true, Position = new Vector3(.25f, 1.1f, -.35f), Rotation = Quaternion.Identity, Aim = Quaternion.Identity, AimFrom = new Vector3(.25f, 1.1f, -.35f) },
        };
        public RigSample Read() => Sample;
        public void Buzz(int hand, float strength, float seconds) { }
    }
}
