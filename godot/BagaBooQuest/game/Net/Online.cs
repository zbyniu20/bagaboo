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
        sealed class Other { public GorillaView Body; public Label3D Tag; public Label3D[] Roles = Array.Empty<Label3D>(); public PlayerState Shown; public string Fur; public float Talk, Wait; public Hammer Tool; public MeshInstance3D Glow; }
        public Room Room { get; private set; } public VoiceChat Talk { get; private set; } public bool Active => Room.Mode != Room.Modes.Solo;
        readonly Dictionary<int, Other> others = new Dictionary<int, Other>(); GameRoot root; PeerTransport net; Invite invite; ulong inviteEnd; int inviteShown; bool wasActive; string called; int frame;

        public static Online Create(GameRoot root, string server)
        {
            var o = new Online { Name = "Online", root = root }; root.AddChild(o); o.net = new PeerTransport(server); var reserved = new HashSet<string>(root.Data.ImportRules().ReservedNames); o.Room = new Room(o.net, () => Time.GetTicksMsec() / 1000.0, reserved, () => new JObject { ["name"] = root.Nick, ["color"] = "#" + root.Fur().ToHtml(false), ["hideTag"] = root.TagHidden });
            o.Room.Toast = t => root.Toast(t); o.Room.Changed = root.OnlineChanged; o.Room.Called = o.Invited; o.Room.Invited = l => o.called = l; o.Talk = new VoiceChat { Name = "Voice" }; o.AddChild(o.Talk); o.Room.Voice = (s, f) => o.Talk.Hear(s, f); o.Talk.Send = f => o.Room.SendVoice(f); o.Room.LevelEvent = (d, s) => root.Script?.Receive(d, s); return o;
        }
        public override void _ExitTree() { Room.Changed = () => { }; Room.Leave(); net.Close(); }

        /// <summary>Co klatkę, po ruchu gracza.</summary>
        public void Step(float dt)
        {
            net.Poll(); if (Active != wasActive) { wasActive = Active; if (Active) Talk.Start(); else Talk.Stop(); } if (Active) { Talk.Step(dt); root.Player.Body.Voice = Talk.Level; Room.SetState(Mine()); } Room.Tick(); ShowOthers(dt); ShowInvite(); StaffDoor();
        }
        PlayerState Mine()
        {
            var p = root.Player; HandPose l = p.Hand(0), r = p.Hand(1); var s = new PlayerState { Head = Pack(p.HeadAt, p.HeadFacing), Left = Pack(l.Position, l.Rotation), Right = Pack(r.Position, r.Rotation), Voice = Byte(Talk.Level), Fear = Byte(p.Body.Fear), Scale = (float)p.Motor.Size, Tool = root.Admin.Equipped };
            s.Left.Trigger = Byte(l.Trigger); s.Left.Grip = Byte(l.Grip); s.Right.Trigger = Byte(r.Trigger); s.Right.Grip = Byte(r.Grip); return s;
        }
        static byte Byte(float v) => (byte)Mathf.Clamp(Mathf.RoundToInt(v * 255), 0, 255);
        static NetPose Pack(Vector3 p, Quaternion q) => new NetPose { X = p.X, Y = p.Y, Z = p.Z, Qx = q.X, Qy = q.Y, Qz = q.Z, Qw = q.W };

        // ---------- INNI GRACZE ----------
        void ShowOthers(float dt)
        {
            frame++; Talk.Crowd(Room.Players.Count + 1); var ear = root.Player.HeadAt; foreach (int s in others.Keys.Where(s => !Room.Players.ContainsKey(s)).ToArray()) { Drop(others[s]); others.Remove(s); Talk.Forget(s); }
            foreach (var p in Room.Players.Values)
            {
                if (p.State == null) { Talk.Place(p.Slot, null, ear); continue; } if (!others.TryGetValue(p.Slot, out var o)) { others[p.Slot] = o = new Other { Body = GorillaView.Create(root.Mats, Colors.Gray, false), Tag = Sign(p.Name, Colors.White) }; AddChild(o.Body); }
                string fur = p.Look["color"]?.Type == JTokenType.String ? (string)p.Look["color"] : ""; if (fur != o.Fur) { o.Fur = fur; o.Body.SetFur(Color.HtmlIsValid(fur) ? Color.FromHtml(fur) : new Color(.35f, .3f, .3f)); }
                bool here = !root.Busy && p.Place == root.Place, named = here && !root.Calm; o.Body.Visible = here; o.Tag.Visible = named; var tags = p.Look["hideTag"] is JValue { Value: true } ? Staff.Tags(Rank.Player) : Staff.Tags(p.Rank); if (tags.Length != o.Roles.Length) { foreach (var l in o.Roles) l.QueueFree(); o.Roles = tags.Select(t => Sign(t.Text, new Color(t.Color))).ToArray(); } foreach (var l in o.Roles) l.Visible = named;
                bool xray = here && root.Admin.Xray; if (xray) o.Glow ??= XrayGlow(); if (o.Glow != null) o.Glow.Visible = xray; o.Tag.NoDepthTest = xray; o.Tag.Modulate = xray ? new Color("7dff5a") : Colors.White; var tool = here ? p.State.Tool : Tool.None; if ((o.Tool?.Kind ?? Tool.None) != tool) { o.Tool?.QueueFree(); o.Tool = Hammer.Create(tool, root.Mats, this); } if (!here) { o.Shown = null; Talk.Place(p.Slot, null, ear); continue; }
                var t = p.State; o.Wait += dt; float away = At(t.Head).DistanceTo(ear); int skip = away > 12 ? 4 : away > 6 || others.Count > 12 && away > 3 ? 2 : 1; if (o.Shown != null && (frame + p.Slot) % skip != 0) continue; float step = o.Wait; o.Wait = 0;   // dalecy gracze ruszają się rzadziej: przy 30 osobach to większość kosztu
                bool jump = o.Shown == null || At(o.Shown.Head).DistanceTo(At(t.Head)) > 3; if (jump) o.Shown = new PlayerState { Scale = t.Scale }; float k = jump ? 1 : 1 - Mathf.Exp(-step * 16); Blend(ref o.Shown.Head, t.Head, k); Blend(ref o.Shown.Left, t.Left, k); Blend(ref o.Shown.Right, t.Right, k); float size = o.Shown.Scale = Mathf.Lerp(o.Shown.Scale, t.Scale, k);
                var head = At(o.Shown.Head); o.Talk = Mathf.Lerp(o.Talk, p.Muted ? 0 : t.Voice / 255f, Mathf.Min(1, step * 14)); o.Body.Voice = o.Talk; o.Body.Fear = t.Fear / 255f; o.Body.OnlyHands(head.DistanceTo(ear) < .9f * Mathf.Min(1, size)); HandPose right = Palm(o.Shown.Right, t.Right); o.Body.Pose(head, Turn(o.Shown.Head), size, Palm(o.Shown.Left, t.Left), right, step); o.Tool?.Hold(right, size);
                float up = .42f * size; o.Tag.Position = head + Vector3.Up * up; for (int i = 0; i < o.Roles.Length; i++) o.Roles[i].Position = head + Vector3.Up * (up + .13f * (o.Roles.Length - i)); if (o.Glow != null) { o.Glow.Position = head + Vector3.Down * .3f * size; o.Glow.Scale = new Vector3(.9f, 1.7f, .9f) * size; } Talk.Place(p.Slot, head, ear);
            }
        }
        Label3D Sign(string text, Color c) { var l = Panel.Label(text, .11f, c); l.Billboard = BaseMaterial3D.BillboardModeEnum.Enabled; l.OutlineSize = 14; l.VisibilityRangeEnd = 16; AddChild(l); return l; }
        static void Drop(Other o) { o.Body.QueueFree(); o.Tag.QueueFree(); o.Tool?.QueueFree(); o.Glow?.QueueFree(); foreach (var l in o.Roles) l.QueueFree(); }
        MeshInstance3D XrayGlow() { var g = new MeshInstance3D { Mesh = new SphereMesh { Radius = .5f, Height = 1, RadialSegments = 12, Rings = 6, Material = xrayLook ??= new StandardMaterial3D { ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded, Transparency = BaseMaterial3D.TransparencyEnum.Alpha, NoDepthTest = true, DisableFog = true, RenderPriority = 11, AlbedoColor = new Color(.22f, 1, .08f, .4f) } }, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; AddChild(g); return g; }
        StandardMaterial3D xrayLook;
        /// <summary>Gracze widoczni w tym samym miejscu, do trafień młotkiem.</summary>
        public IEnumerable<(int slot, string name, Vector3 head, float size)> Near() => others.Where(o => o.Value.Shown != null).Select(o => (o.Key, Room.Players[o.Key].Name, At(o.Value.Shown.Head), o.Value.Shown.Scale)).ToArray();
        /// <summary>Zaproszenie admina do Staff room albo odesłanie do lobby. Kto stracił prawo do pobytu, wraca do lobby sam.</summary>
        void StaffDoor()
        {
            if (root.Busy || root.Level == null) return; if (called != null) { string to = called; called = null; if (root.LevelId != to) { root.Toast(to == "staff" ? "The game owner invited you to the staff room" : "The game owner sent you back to the lobby"); root.Travel(to, new JObject()); } return; } if (root.LevelId == "staff" && !Room.MayEnterStaff && !DevTools.Free) root.Travel("lobby", new JObject());
        }
        static Vector3 At(in NetPose p) => new Vector3(p.X, p.Y, p.Z); static Quaternion Turn(in NetPose p) => new Quaternion(p.Qx, p.Qy, p.Qz, p.Qw).Normalized();
        static void Blend(ref NetPose a, in NetPose b, float k) { var p = At(a).Lerp(At(b), k); var q = k >= 1 ? Turn(b) : Turn(a).Slerp(Turn(b), k); a = Pack(p, q); }
        static HandPose Palm(in NetPose at, in NetPose now) => new HandPose { Position = At(at), Rotation = Turn(at), Trigger = now.Trigger / 255f, Grip = now.Grip / 255f, Thumb = now.Trigger / 510f };

        // ---------- ZAPROSZENIE ----------
        /// <summary>Nikogo nie ściągamy siłą: 10 s na decyzję, brak odpowiedzi = odmowa i zostajemy.</summary>
        void Invited(Invite i)
        {
            var info = root.Data.Levels.FirstOrDefault(l => l.Id == i.Level); if (info == null || info.Kind == "virtual" || i.Level == "staff" || !LevelView.Exists(i.Level) || root.Place == GameRoot.PlaceOf(i.Level, Seed(i.Data))) { Room.Answer(i, null); return; } invite = i; inviteEnd = Time.GetTicksMsec() + (ulong)(Room.InviteTime * 1000); inviteShown = -1; root.Audio.Play("click", root.Player.HeadAt); root.Player.Buzz(2, .4, 90);
        }
        public static uint? Seed(JObject d) => d?["seed"] is JValue { Value: long n } && n > 0 && n <= 1000000000 ? (uint)n : null;
        void ShowInvite()
        {
            if (invite == null) return; if (!Active) { invite = null; root.Close(); return; } float wait = ((long)inviteEnd - (long)Time.GetTicksMsec()) / 1000f; if (wait <= 0) { Answer(false, "No answer: you stay here.", true); return; } if (root.Busy) return;
            int left = Mathf.CeilToInt(wait); if (left == inviteShown) return; inviteShown = left; var p = root.Open(1.1f, .55f, true); p.Text(invite.Door ? "The host is going to" : invite.From + " invites you to play", 0, .19f, .045f, new Color(.8f, .78f, .84f), HorizontalAlignment.Center, 1.0f); p.Text(root.Data.Levels.First(l => l.Id == invite.Level).Name, 0, .09f, .08f, new Color(1, .5f, .12f));
            p.AddButton("Accept", -.22f, -.07f, .38f, .13f, Accept); p.AddButton("Decline", .22f, -.07f, .38f, .13f, () => Answer(false, "Declined: you stay here.")); p.Text(left + " s", 0, -.21f, .04f, Colors.White);
        }
        void Answer(bool yes, string text, bool late = false) { var i = invite; invite = null; Room.Answer(i, yes, late); if (inviteShown >= 0) root.Close(); root.Toast(text); }
        public bool Inviting => invite != null;
        /// <summary>Odpowiedź na zaproszenie z testów automatycznych.</summary>
        public void Accept() { if (invite is { } i) { Answer(true, i.Door ? "Following the host..." : "Joining " + i.From + "..."); root.Travel(i.Level, i.Data); } }
    }
}
