using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using BagaBoo.Core;
using BagaBoo.Core.Rules;
using BagaBoo.Core.Save;
using BagaBoo.Core.World;
using Godot;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Game
{
    /// <summary>Start gry i przejścia między miejscami. Wszystkie obiekty powstają tu, scena startowa ma tylko ten węzeł.</summary>
    public sealed partial class GameRoot : Node3D
    {
        static readonly StringName FadeAmount = "amount";
        public PlayerRig Player { get; private set; }
        public LevelView Level { get; private set; }
        public GameData Data { get; private set; }
        public JObject Save { get; private set; }
        public Materials Mats { get; private set; }
        public Sounds Audio { get; private set; }
        public LevelScript Script { get; private set; }
        public Panel Panel { get; private set; }
        public string LevelId => Level?.Layout.Id;
        public bool Busy { get; private set; }
        public bool HasPlace => Level != null && !Busy;
        readonly Queue<(string text, float seconds)> toasts = new Queue<(string, float)>(); readonly bool[] wasTrigger = new bool[2]; readonly MeshInstance3D[] lasers = new MeshInstance3D[2];
        SaveStore store; DoorLock doors; Portal[] portals; Label3D hint; MeshInstance3D fadeQuad; Doll scareDoll; float hintLeft, fade = 1, scareLeft, guard; double clock; string previous, loadNote;

        public override void _Ready()
        {
            Data = new GameData(FileAccess.GetFileAsString("res://game-data.json")); store = new SaveStore(new DiskSaveFiles(DevTools.SaveDir ?? ProjectSettings.GlobalizePath("user://"))); var loaded = store.Load(out var data); Save = data ?? new JObject(); if (loaded == LoadResult.Unreadable) store.SetAside("unreadable-" + DateTime.UtcNow.ToString("yyyyMMddHHmmss"));
            loadNote = loaded == LoadResult.Unreadable ? "Your save could not be read. It was kept, and a new game started." : loaded == LoadResult.RestoredBackup ? "Your save was restored from the backup." : null;
            AddChild(new WorldEnvironment { Environment = new Godot.Environment { BackgroundMode = Godot.Environment.BGMode.Color, BackgroundColor = Colors.Black, AmbientLightSource = Godot.Environment.AmbientSource.Disabled, ReflectedLightSource = Godot.Environment.ReflectionSource.Disabled } });
            Mats = new Materials(); Audio = new Sounds { Name = "Sounds" }; AddChild(Audio); var xr = StartXr(); Player = PlayerRig.Create(Mats, xr != null ? new XrInput(xr) : new StillInput(), xr != null, Audio, Fur()); AddChild(Player);
            for (int i = 0; i < 2; i++) { lasers[i] = new MeshInstance3D { Mesh = new BoxMesh { Size = Vector3.One, Material = Mats.Ui }, Visible = false, TopLevel = true, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; AddChild(lasers[i]); }
            fadeQuad = new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One * 2, Material = Mats.Fade }, ExtraCullMargin = 16000, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; Player.Eyes.AddChild(fadeQuad);
            hint = Panel.Label("", .055f, Colors.White); hint.Position = new Vector3(0, -.34f, -1.4f); hint.OutlineSize = 16; hint.NoDepthTest = true; hint.RenderPriority = 40; hint.OutlineRenderPriority = 39; hint.AutowrapMode = TextServer.AutowrapMode.WordSmart; hint.Width = 1.3f / hint.PixelSize; Player.Eyes.AddChild(hint);
            if (!DevTools.Start(this)) _ = Go("lobby", null, true);
        }
        OpenXRInterface StartXr()
        {
            if (XRServer.FindInterface("OpenXR") is not OpenXRInterface xr || !xr.IsInitialized()) return null;
            var v = GetViewport(); v.UseXR = true; v.VrsMode = Viewport.VrsModeEnum.XR; DisplayServer.WindowSetVsyncMode(DisplayServer.VSyncMode.Disabled);
            xr.SessionBegun += () => { foreach (var r in xr.GetAvailableDisplayRefreshRates()) if (Mathf.IsEqualApprox(r.AsSingle(), 90)) { xr.DisplayRefreshRate = 90; Engine.PhysicsTicksPerSecond = 90; } };
            xr.PoseRecentered += () => XRServer.CenterOnHmd(XRServer.RotationMode.ResetButKeepTilt, true); return xr;
        }
        Color Fur() { var c = (string)Save.SelectToken("game.look.color"); return c != null && Color.HtmlIsValid(c) ? Color.FromHtml(c) : new Color(.19f, .185f, .20f); }

        /// <summary>Komunikat przed oczami. Kolejne czekają na swoją kolej, ale kolejka jest krótka, żeby nie pokazywać starych wiadomości.</summary>
        public void Toast(string text, float seconds = 2.6f) { if (text == hint.Text && hintLeft > -.1f) { hintLeft = Mathf.Max(hintLeft, seconds); return; } if (toasts.Count > 0 && toasts.Last().text == text) return; if (toasts.Count >= 4) toasts.Dequeue(); toasts.Enqueue((text, seconds)); }
        void ShowToast(float dt) { hintLeft -= dt; if (hintLeft <= 0 && toasts.Count > 0) { var t = toasts.Dequeue(); hint.Text = t.text; hintLeft = t.seconds; } hint.Visible = hintLeft > 0; }
        public void Travel(string id) => _ = Go(id);
        public void Blink() => fade = 1;
        public void AddPortal(string target, Box box, Vec3d? spawn) { Level.Layout.Portals.Add(new LevelLayout.Portal { Target = target, Box = box, Spawn = spawn }); portals = Level.Layout.Portals.Select(p => new Portal(p.Target, p.Box)).ToArray(); }
        /// <summary>Nagroda za przejście i rekord czasu, z komunikatami jak w oryginale.</summary>
        public void Reward(string level, int first, int repeat, string label, double seconds)
        {
            var now = DateTime.Now; var df = Difficulty.For(Save, level); var r = LevelReward.Give(Save, level, first, repeat, now.Year + "-" + now.Month + "-" + now.Day, NowMs);
            Toast(r.LimitReached ? "Daily reward limit for this level reached. Come back tomorrow!" : $"+{r.Amount} Bones: {(r.First ? "first " : "")}{label}{(df == Difficulty.Normal ? "" : " [" + df.Name + "]")}"); if (r.NightmareBonus > 0) Toast($"+{r.NightmareBonus} Bones: first Nightmare clear!");
            if (df == Difficulty.Easy) Toast("Easy runs do not count for records"); else if (LevelReward.Record(Save, level, seconds)) Toast("New record: " + Clock(seconds));
        }
        public static string Clock(double seconds) { int s = (int)seconds; return $"{s / 60}:{s % 60:00}"; }
        static long NowMs => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        public void Unlock(string id) { var t = Achievements.Unlock(Save, Data, id, NowMs); if (t != null) Toast(t); }
        /// <summary>Twarz potwora tuż przed oczami i krzyk; bez błysków, żeby nie szkodzić osobom wrażliwym na światło.</summary>
        public void Scare() { Audio.Play("scream", Player.HeadAt, 1, 1.15f); Player.Buzz(2, 1, 350); scareLeft = .75f; if (scareDoll == null) { scareDoll = Doll.Create("mannequin", Mats, this); scareDoll.Eyes(true); scareDoll.Hunting = true; } }
        void ShowScare(float dt)
        {
            if (scareDoll == null) return; scareLeft -= dt; scareDoll.Visible = scareLeft > 0; if (scareLeft <= 0) return; var f = Player.Forward; f.Y = 0; f = f.LengthSquared() < .01f ? Vector3.Forward : f.Normalized(); float k = Mathf.Clamp(1 - scareLeft / .75f, 0, 1); var at = Player.HeadAt + f * Mathf.Lerp(1.1f, .5f, Mathf.Min(1, k * 4)); at.Y = Player.HeadAt.Y - 1.72f; scareDoll.Move(at, -f, dt);
        }

        SignalAwaiter Frame() => ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        public async Task Go(string id, Vec3d? spawn = null, bool first = false)
        {
            if (Busy) return; Busy = true; Close(); if (!first) { Audio.Play("door", Player.HeadAt, .7f); while (fade < 1) await Frame(); }
            if (!LevelView.Exists(id)) { Toast("This place is not in the preview yet"); Busy = false; return; }
            if (Level != null) { previous = LevelId; Script?.End(); Script = null; Level.QueueFree(); Level = null; toasts.Clear(); await Frame(); }
            Level = await LevelView.Load(id, Mats, async () => await Frame(), id == "maze" ? MazeLevel.Prepare : null); AddChild(Level); var info = Data.Levels.First(l => l.Id == id); var at = spawn ?? Level.Layout.Spawn; Player.TorchOn = info.Kind == "level"; Player.Enter(Level.Layout.Motor, at, info.Kind == "level" ? new Color(.62f, .62f, .68f) : new Color(.95f, .92f, .90f));
            Script = LevelScript.For(id, Level, this); portals = Level.Layout.Portals.Select(p => new Portal(p.Target, p.Box)).ToArray(); doors = new DoorLock(id, previous, at, portals); Audio.Ambient(info.Theme ?? "calm"); await Frame(); Busy = false; Toast(info.Name, 1.8f);
            if (first) Title(); if (first && loadNote != null) Toast(loadNote, 6);
        }
        public override void _Process(double delta)
        {
            float dt = Mathf.Min((float)delta, .1f); clock += dt; guard -= dt; Player.Step(dt); fade = Mathf.MoveToward(fade, Busy ? 1 : 0, dt * 3.5f); fadeQuad.Visible = fade > .001f; Mats.Fade.SetShaderParameter(FadeAmount, fade); ShowToast(dt); ShowScare(dt);
            if (Panel != null && Panel.Lost(Player.HeadAt, Player.Forward)) Panel.PlaceBefore(Player.HeadAt, Player.Forward, 1.5f);
            if (HasPlace && Panel == null) Script?.Step(dt);   // panel zatrzymuje przebieg poziomu w grze solo
            Point(); if (Player.Sample.Left.MenuDown || Player.Sample.Left.SecondaryDown) { if (Panel != null) Close(); else Pause(); }
            if (Player.Sample.Right.PrimaryDown) Player.TorchOn = !Player.TorchOn;
            if (HasPlace && Panel == null && !Player.Frozen) CheckDoors();
        }
        void CheckDoors()
        {
            var me = Player.Motor.Position; doors.Tick(clock, me, portals);
            for (int i = 0; i < portals.Length; i++) { var p = portals[i]; if (!p.Zone.Contains(me)) continue; if (doors.Blocks(p.Target, clock)) { Toast(doors.Message(clock), .4f); continue; } if (p.Target == "staff") { Toast("Staff only"); continue; } _ = Go(p.Target, Level.Layout.Portals[i].Spawn); return; }
        }
        void Point()
        {
            for (int i = 0; i < 2; i++)
            {
                bool down = Player.Sample.Hand(i).Trigger > .6f, click = down && !wasTrigger[i]; wasTrigger[i] = down; lasers[i].Visible = false; if (Panel == null) continue; var (from, dir) = Player.Laser(i); if (!Panel.Point(from, dir, click && guard <= 0, out var at, out bool over)) continue; if (click) Audio.Play("click", at, .6f);
                if (Panel == null || at.DistanceTo(from) < .05f) continue; lasers[i].Visible = true; lasers[i].GlobalTransform = new Transform3D(new Basis(Convert.Look(at - from, Mathf.Abs(dir.Y) > .95f ? Vector3.Right : Vector3.Up)) * Basis.FromScale(new Vector3(.004f, .004f, at.DistanceTo(from))), (from + at) / 2); lasers[i].SetInstanceShaderParameter("color", over ? new Color(1, .5f, .1f) : new Color(1, 1, 1, .5f));
            }
        }
        public void Close() { Panel?.QueueFree(); Panel = null; }
        public Panel Open(float w, float h) { Close(); guard = .25f; Panel = Panel.Create(Mats, this, w, h, new Color(.05f, .04f, .07f, .94f)); Panel.PlaceBefore(Player.HeadAt, Player.Forward, 1.5f); return Panel; }
        public void Title()
        {
            var p = Open(1.25f, .95f); p.Text("BagaBoo", 0, .32f, .17f, new Color(1, .5f, .12f)); p.Text("Preview", 0, .20f, .04f, new Color(.7f, .66f, .74f));
            p.AddButton("Play solo as Guest", 0, .07f, .85f, .14f, () => { Persist(); Close(); }); p.AddButton("Choose a place", 0, -.10f, .85f, .14f, () => Places(0)); p.Text("Push off the ground with your hands to move.\nRight stick looks around. A = lamp, Y or Menu = this panel.", 0, -.32f, .036f, new Color(.8f, .78f, .84f));
        }
        void Pause()
        {
            var p = Open(1.0f, .85f); p.Text(Data.Levels.FirstOrDefault(l => l.Id == LevelId)?.Name ?? "BagaBoo", 0, .32f, .07f, Colors.White); p.AddButton("Continue", 0, .17f, .75f, .12f, Close); p.AddButton("Back to Lobby", 0, .02f, .75f, .12f, () => Travel("lobby"), LevelId != "lobby"); p.AddButton("Choose a place", 0, -.13f, .75f, .12f, () => Places(0));
            p.AddButton(Player.Motor.SnapTurn ? "Turning: snap" : "Turning: smooth", 0, -.28f, .75f, .12f, () => { Player.Motor.SnapTurn = !Player.Motor.SnapTurn; Pause(); });
        }
        void Places(int page)
        {
            var all = Data.Playable.Where(l => !l.Hidden && l.Id != "staff").ToArray(); const int per = 12; var p = Open(1.5f, 1.1f); p.Text("Choose a place", 0, .46f, .07f, new Color(1, .5f, .12f));
            for (int i = 0; i < per && page * per + i < all.Length; i++) { var l = all[page * per + i]; p.AddButton(l.Name, -.47f + (i % 3) * .47f, .32f - i / 3 * .16f, .45f, .13f, () => Travel(l.Id)); }
            p.AddButton("<", -.5f, -.44f, .2f, .12f, () => Places(page - 1), page > 0); p.AddButton("Close", 0, -.44f, .4f, .12f, Close); p.AddButton(">", .5f, -.44f, .2f, .12f, () => Places(page + 1), (page + 1) * per < all.Length);
        }
        public void Persist() { try { store.Save(Save); } catch (System.IO.IOException e) { Toast("Saving failed: " + e.GetType().Name); } }
        public override void _Notification(int what) { if ((what == NotificationApplicationPaused || what == NotificationWMCloseRequest) && Save != null) Persist(); }
    }
}
