using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core.Net;
using Godot;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Game.Net
{
    /// <summary>Gra razem: spina pokój z grą. Wysyła pozę gracza, pokazuje pozostałych w tym samym miejscu, przekazuje zaproszenia gospodarza i głos.</summary>
    public sealed partial class Online : Node3D
    {
        sealed class Other { public GorillaView Body; public Label3D Tag; public PlayerState Shown; public string Fur; public float Talk; }
        public const double InviteTime = 10; public Room Room { get; private set; } public VoiceChat Talk { get; private set; } public bool Active => Room.Mode != Room.Modes.Solo;
        readonly Dictionary<int, Other> others = new Dictionary<int, Other>(); GameRoot root; PeerTransport net; (string level, JObject data)? invite; double inviteLeft; int inviteShown; bool wasActive;

        public static Online Create(GameRoot root, string server)
        {
            var o = new Online { Name = "Online", root = root }; root.AddChild(o); o.net = new PeerTransport(server); var reserved = new HashSet<string>(root.Data.ImportRules().ReservedNames); o.Room = new Room(o.net, () => Time.GetTicksMsec() / 1000.0, reserved, () => new JObject { ["name"] = root.Nick, ["color"] = "#" + root.Fur().ToHtml(false) });
            o.Room.Toast = t => root.Toast(t); o.Room.Changed = root.OnlineChanged; o.Room.Follow = o.Invited; o.Talk = new VoiceChat { Name = "Voice" }; o.AddChild(o.Talk); o.Room.Voice = (s, f) => o.Talk.Hear(s, f); o.Talk.Send = f => o.Room.SendVoice(f); o.Room.LevelEvent = (d, s) => root.Script?.Receive(d, s); return o;
        }
        public override void _ExitTree() { Room.Changed = () => { }; Room.Leave(); net.Close(); }

        /// <summary>Co klatkę, po ruchu gracza.</summary>
        public void Step(float dt)
        {
            net.Poll(); if (Active != wasActive) { wasActive = Active; if (Active) Talk.Start(); else Talk.Stop(); } if (Active) { Talk.Step(dt); root.Player.Body.Voice = Talk.Level; Room.SetState(Mine()); } Room.Tick(); ShowOthers(dt); ShowInvite(dt);
        }
        PlayerState Mine()
        {
            var p = root.Player; HandPose l = p.Hand(0), r = p.Hand(1); var s = new PlayerState { Head = Pack(p.HeadAt, p.HeadFacing), Left = Pack(l.Position, l.Rotation), Right = Pack(r.Position, r.Rotation), Voice = Byte(Talk.Level), Fear = Byte(p.Body.Fear) };
            s.Left.Trigger = Byte(l.Trigger); s.Left.Grip = Byte(l.Grip); s.Right.Trigger = Byte(r.Trigger); s.Right.Grip = Byte(r.Grip); return s;
        }
        static byte Byte(float v) => (byte)Mathf.Clamp(Mathf.RoundToInt(v * 255), 0, 255);
        static NetPose Pack(Vector3 p, Quaternion q) => new NetPose { X = p.X, Y = p.Y, Z = p.Z, Qx = q.X, Qy = q.Y, Qz = q.Z, Qw = q.W };

        // ---------- INNI GRACZE ----------
        void ShowOthers(float dt)
        {
            foreach (int s in others.Keys.Where(s => !Room.Players.ContainsKey(s)).ToArray()) { others[s].Body.QueueFree(); others[s].Tag.QueueFree(); others.Remove(s); }
            foreach (var p in Room.Players.Values)
            {
                if (p.State == null) continue; if (!others.TryGetValue(p.Slot, out var o)) { others[p.Slot] = o = new Other { Body = GorillaView.Create(root.Mats, Colors.Gray, false), Tag = Panel.Label(p.Name, .11f, Colors.White) }; AddChild(o.Body); o.Tag.Billboard = BaseMaterial3D.BillboardModeEnum.Enabled; o.Tag.OutlineSize = 14; AddChild(o.Tag); }
                string fur = p.Look["color"]?.Type == JTokenType.String ? (string)p.Look["color"] : ""; if (fur != o.Fur) { o.Fur = fur; o.Body.SetFur(Color.HtmlIsValid(fur) ? Color.FromHtml(fur) : new Color(.35f, .3f, .3f)); }
                bool here = !root.Busy && p.Place == root.Place; o.Body.Visible = here; o.Tag.Visible = here && !root.Calm; if (!here) { o.Shown = null; continue; }
                var t = p.State; bool jump = o.Shown == null || At(o.Shown.Head).DistanceTo(At(t.Head)) > 3; if (jump) o.Shown = new PlayerState(); float k = jump ? 1 : 1 - Mathf.Exp(-dt * 16); Blend(ref o.Shown.Head, t.Head, k); Blend(ref o.Shown.Left, t.Left, k); Blend(ref o.Shown.Right, t.Right, k);
                var head = At(o.Shown.Head); o.Talk = Mathf.Lerp(o.Talk, p.Muted ? 0 : t.Voice / 255f, Mathf.Min(1, dt * 14)); o.Body.Voice = o.Talk; o.Body.Fear = t.Fear / 255f; o.Body.OnlyHands(head.DistanceTo(root.Player.HeadAt) < .9f); o.Body.Pose(head, Turn(o.Shown.Head), 1, Palm(o.Shown.Left, t.Left), Palm(o.Shown.Right, t.Right), dt); o.Tag.Position = head + Vector3.Up * .42f;
            }
        }
        static Vector3 At(in NetPose p) => new Vector3(p.X, p.Y, p.Z); static Quaternion Turn(in NetPose p) => new Quaternion(p.Qx, p.Qy, p.Qz, p.Qw).Normalized();
        static void Blend(ref NetPose a, in NetPose b, float k) { var p = At(a).Lerp(At(b), k); var q = k >= 1 ? Turn(b) : Turn(a).Slerp(Turn(b), k); a = Pack(p, q); }
        static HandPose Palm(in NetPose at, in NetPose now) => new HandPose { Position = At(at), Rotation = Turn(at), Trigger = now.Trigger / 255f, Grip = now.Grip / 255f, Thumb = now.Trigger / 510f };

        // ---------- ZAPROSZENIE ----------
        /// <summary>Gospodarz przeszedł przez drzwi. Nikogo nie ściągamy siłą: 10 s na decyzję, brak odpowiedzi = zostajemy.</summary>
        void Invited(string level, JObject data)
        {
            var info = root.Data.Levels.FirstOrDefault(l => l.Id == level); if (info == null || info.Kind == "virtual" || level == "staff" || !LevelView.Exists(level) || root.Place == GameRoot.PlaceOf(level, Seed(data))) return; invite = (level, data); inviteLeft = InviteTime; inviteShown = -1;
        }
        public static uint? Seed(JObject d) => d?["seed"] is JValue { Value: long n } && n > 0 && n <= 1000000000 ? (uint)n : null;
        void ShowInvite(float dt)
        {
            if (invite == null || root.Busy) return; if (Room.Mode != Room.Modes.Guest) { invite = null; root.Close(); return; } inviteLeft -= dt; var (level, data) = invite.Value; if (inviteLeft <= 0) { Answer(false, "No answer: you stay here and do not play."); return; }
            int left = Mathf.CeilToInt(inviteLeft); if (left == inviteShown) return; inviteShown = left; var p = root.Open(1.0f, .55f, true); p.Text("The host is going to", 0, .19f, .045f, new Color(.8f, .78f, .84f)); p.Text(root.Data.Levels.First(l => l.Id == level).Name, 0, .09f, .08f, new Color(1, .5f, .12f));
            p.AddButton("Accept", -.22f, -.07f, .38f, .13f, () => { Answer(true, "Following the host..."); root.Travel(level, data); }); p.AddButton("Decline", .22f, -.07f, .38f, .13f, () => Answer(false, "Declined: you stay here and do not play.")); p.Text(left + " s", 0, -.21f, .04f, Colors.White);
        }
        void Answer(bool yes, string text) { invite = null; root.Close(); root.Toast(text); }
        public bool Inviting => invite != null;
        /// <summary>Odpowiedź na zaproszenie z testów automatycznych.</summary>
        public void Accept() { if (invite is { } i) { Answer(true, "Following the host..."); root.Travel(i.level, i.data); } }
    }
}
