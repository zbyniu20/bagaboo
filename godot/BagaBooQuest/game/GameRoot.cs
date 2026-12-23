using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using BagaBoo.Core;
using BagaBoo.Core.Rules;
using BagaBoo.Core.Save;
using BagaBoo.Core.World;
using BagaBoo.Core.Net;
using BagaBoo.Game.Net;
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
        public Online Online { get; private set; }
        public Halls Halls { get; private set; }
        /// <summary>Bieżąca wizyta: mutator, nastrój i data Daily Run (null poza nim).</summary>
        public Visit Visit { get; private set; }
        public string DailyDate { get; private set; }
        public string LevelId => Level?.Layout.Id;
        /// <summary>Miejsce z układem: gracze widzą się tylko w tym samym. Gospodarz i goście mają wspólne ziarno.</summary>
        public string Place { get; private set; } = "";
        public static string PlaceOf(string id, uint? seed) => id == "maze" && seed != null ? id + "-" + seed : id;
        /// <summary>BagaBoo Games: bez straszenia i bez nicków nad głowami.</summary>
        public bool Calm { get; private set; }
        public bool Busy { get; private set; }
        public bool HasPlace => Level != null && !Busy;
        readonly Queue<(string text, float seconds)> toasts = new Queue<(string, float)>(); readonly bool[] wasTrigger = new bool[2]; readonly MeshInstance3D[] lasers = new MeshInstance3D[2];
        SaveStore store; DoorLock doors; Portal[] portals; Label3D hint; MeshInstance3D fadeQuad; Doll scareDoll; float hintLeft, fade = 1, scareLeft, guard; double clock; string previous, loadNote, shown;

        public override void _Ready()
        {
            Data = new GameData(FileAccess.GetFileAsString("res://game-data.json")); Halls = new Halls(Data); store = new SaveStore(new DiskSaveFiles(DevTools.SaveDir ?? ProjectSettings.GlobalizePath("user://"))); var loaded = store.Load(out var data); Save = data ?? new JObject(); Say.Use((string)Save["lang"]); if (loaded == LoadResult.Unreadable) store.SetAside("unreadable-" + DateTime.UtcNow.ToString("yyyyMMddHHmmss"));
            loadNote = loaded == LoadResult.Unreadable ? "Your save could not be read. It was kept, and a new game started." : loaded == LoadResult.RestoredBackup ? "Your save was restored from the backup." : null;
            AddChild(new WorldEnvironment { Environment = new Godot.Environment { BackgroundMode = Godot.Environment.BGMode.Color, BackgroundColor = Colors.Black, AmbientLightSource = Godot.Environment.AmbientSource.Disabled, ReflectedLightSource = Godot.Environment.ReflectionSource.Disabled } });
            Mats = new Materials(); Audio = new Sounds { Name = "Sounds" }; AddChild(Audio); var xr = StartXr(); Player = PlayerRig.Create(Mats, xr != null ? new XrInput(xr) : new StillInput(), xr != null, Audio, Fur()); AddChild(Player); Online = Online.Create(this, DevTools.Server); StartAccount();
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
        static readonly string[] Furs = { "#3d2314", "#30303a", "#7a4a2a", "#e0302c", "#f07818", "#f2c81e", "#4cc030", "#1fa8a0", "#2a7af0", "#6a3ce0", "#f070a8", "#e8e4da" };
        JObject Profile() { if (!(Save["game"] is JObject g)) Save["game"] = g = new JObject(); if (!(g["profile"] is JObject p)) g["profile"] = p = new JObject(); return p; }
        public Color Fur() { var c = Profile()["color"]?.ToString(); return c != null && Color.HtmlIsValid(c) ? Color.FromHtml(c) : Color.FromHtml(Furs[0]); }
        public string Nick { get { if (Account?.Nick != null) return Account.Nick; var n = Profile()["name"]?.ToString(); return string.IsNullOrWhiteSpace(n) ? "Acrobat" : n; } }

        /// <summary>Komunikat przed oczami. Kolejne czekają na swoją kolej, ale kolejka jest krótka, żeby nie pokazywać starych wiadomości.</summary>
        public void Toast(string text, float seconds = 2.6f) { if (text == shown && hintLeft > -.1f) { hintLeft = Mathf.Max(hintLeft, seconds); return; } if (toasts.Count > 0 && toasts.Last().text == text) return; if (toasts.Count >= 4) toasts.Dequeue(); toasts.Enqueue((text, seconds)); }
        void ShowToast(float dt) { hintLeft -= dt; if (hintLeft <= 0 && toasts.Count > 0) { var t = toasts.Dequeue(); hint.Text = Say.T(shown = t.text); hintLeft = t.seconds; } hint.Visible = hintLeft > 0; hint.Position = new Vector3(0, Panel == null ? -.34f : -.66f, -1.4f); }   // przy otwartym panelu pod nim
        /// <summary>Układ obecnego miejsca, żeby zaproszony gracz trafił dokładnie tu.</summary>
        public JObject Shared { get; private set; }
        public void Travel(string id, JObject data = null) => _ = Go(id, null, false, data);
        public void Blink() => fade = 1;
        public void AddPortal(string target, Box box, Vec3d? spawn) { Level.Layout.Portals.Add(new LevelLayout.Portal { Target = target, Box = box, Spawn = spawn }); portals = Level.Layout.Portals.Select(p => new Portal(p.Target, p.Box)).ToArray(); }
        /// <summary>Nagroda za przejście i rekord czasu, z komunikatami jak w oryginale.</summary>
        public void Reward(string level, int first, int repeat, string label, double seconds) { Pay(level, first, repeat, label); RecordTime(level, seconds); }
        public void Pay(string level, int first, int repeat, string label)
        {
            if (Visit?.GivesRewards == false) { Toast("Mutator run: no reward, no record, no progress"); return; } var now = DateTime.Now; var df = Difficulty.For(Save, level); var r = LevelReward.Give(Save, level, first, repeat, now.Year + "-" + now.Month + "-" + now.Day, NowMs, DailyDate);
            Toast(r.LimitReached ? "Daily reward limit for this level reached. Come back tomorrow!" : $"+{r.Amount} Bones: {(r.First ? "first " : "")}{label}{(df == Difficulty.Normal ? "" : " [" + df.Name + "]")}"); if (r.NightmareBonus > 0) Toast($"+{r.NightmareBonus} Bones: first Nightmare clear!"); if (r.DailyBonus > 0) Toast($"+{r.DailyBonus} Bones: Daily Run bonus!");
        }
        public bool RecordTime(string level, double seconds) { if (Visit?.GivesRewards == false) return false; if (Difficulty.For(Save, level) == Difficulty.Easy) { Toast("Easy runs do not count for records"); return false; } bool best = LevelReward.Record(Save, level, seconds, DailyDate); if (best) Toast((DailyDate != null ? "Daily time: " : "New record: ") + Clock(seconds)); return best; }
        public bool RecordScore(string level, int score) => Visit?.GivesRewards != false && LevelReward.Score(Save, level, score);
        public static string Clock(double seconds) { int s = (int)seconds; return $"{s / 60}:{s % 60:00}"; }
        static long NowMs => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        public void Unlock(string id) { var t = Achievements.Unlock(Save, Data, id, NowMs); if (t != null) Toast(t); }
        /// <summary>Twarz potwora tuż przed oczami i krzyk; bez błysków, żeby nie szkodzić osobom wrażliwym na światło.</summary>
        public void Scare(string model = "mannequin") { Audio.Play("scream", Player.HeadAt, 1, 1.15f); Player.Buzz(2, 1, 350); scareLeft = .75f; if (scareDoll?.Name != model) { scareDoll?.QueueFree(); scareDoll = Doll.Create(model, Mats, this); scareDoll.Eyes(true); scareDoll.Hunting = true; } }
        void ShowScare(float dt)
        {
            if (scareDoll == null) return; scareLeft -= dt; scareDoll.Visible = scareLeft > 0; if (scareLeft <= 0) return; var f = Player.Forward; f.Y = 0; f = f.LengthSquared() < .01f ? Vector3.Forward : f.Normalized(); float k = Mathf.Clamp(1 - scareLeft / .75f, 0, 1); var at = Player.HeadAt + f * Mathf.Lerp(1.1f, .5f, Mathf.Min(1, k * 4)); at.Y = Player.HeadAt.Y - 1.72f; scareDoll.Move(at, -f, dt);
        }

        public T ScriptNode<T>() where T : LevelScript => Script as T;
        /// <summary>Klucz rekordu i ducha: osobny dla Nightmare i dla każdego dnia Daily Run.</summary>
        public string RecordKey(string level) { var d = Difficulty.For(Save, level); return DailyDate != null ? Daily.Key(level, d, DailyDate) : d == Difficulty.Nightmare ? level + "_nm" : level; }
        SignalAwaiter Frame() => ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        /// <param name="data">Dane od gospodarza (ziarno układu): idziemy za nim, więc sami nikogo nie prowadzimy.</param>
        public async Task Go(string id, Vec3d? spawn = null, bool first = false, JObject data = null)
        {
            if (Busy) return; Busy = true; Close(); if (!first) { Audio.Play("door", Player.HeadAt, .7f); while (fade < 1) await Frame(); }
            if (!LevelView.Exists(id)) { Toast("This place is not in the preview yet"); Busy = false; return; }
            if (Level != null) { previous = LevelId; Script?.End(); Script = null; Level.QueueFree(); Level = null; toasts.Clear(); await Frame(); }
            string date = Daily.Date(DateTime.UtcNow); bool daily = data == null && Difficulty.For(Save, id) != Difficulty.Easy && Daily.On(Save, id); uint seed = Online.Seed(data) ?? (daily ? Daily.Seed(id, date) : (uint)Random.Shared.Next(1, 1000000000)); DailyDate = Daily.Is(id, seed, date) ? date : null; Visit = new Visit(id, DailyDate != null, Halls.Mutator(id), Random.Shared.NextDouble); Shared = new JObject { ["seed"] = seed }; if (data == null && id != "staff") Online.Room.Lead(id, Shared);
            Level = await LevelView.Load(id, Mats, async () => await Frame(), id == "maze" ? (l, g) => MazeLevel.Prepare(l, g, seed) : null); AddChild(Level); if (Visit.Mutator is { } mut) Level.Dim((float)mut.Hemi, (float)mut.Fog); Place = PlaceOf(id, seed); Online.Room.SetPlace(Place); var info = Data.Levels.First(l => l.Id == id); var at = spawn ?? Level.Layout.Spawn; Calm = info.Kind == "game"; Player.TorchOn = info.Kind == "level"; Player.Enter(Level.Layout.Motor, at, info.Kind == "level" ? new Color(.62f, .62f, .68f) : new Color(.95f, .92f, .90f));
            Script = LevelScript.For(id, Level, this); portals = Level.Layout.Portals.Select(p => new Portal(p.Target, p.Box)).ToArray(); doors = new DoorLock(id, previous, at, portals); Audio.Ambient(info.Theme ?? "calm"); await Frame(); Busy = false; Toast(info.Name, 1.8f); if (DailyDate != null) Toast("Daily Run " + date + ": same layout for everyone"); if (Visit.Mutator != null) Toast("Mutator: " + Visit.Mutator.Name + ". No rewards, no records."); if (Script == null && (info.Kind == "level" || info.Kind == "game")) Toast("Preview: you can look around, this place has no rules yet.", 4);
            if (first) Title(); if (first && loadNote != null) Toast(loadNote, 6);
        }
        public override void _Process(double delta)
        {
            float dt = Mathf.Min((float)delta, .1f); clock += dt; guard -= dt; Player.Step(dt); Online.Step(dt); Admin.Step(dt); Level?.Step(); fade = Mathf.MoveToward(fade, Busy ? 1 : 0, dt * 3.5f); fadeQuad.Visible = fade > .001f; Mats.Fade.SetShaderParameter(FadeAmount, fade); ShowToast(dt); ShowScare(dt); ShowGooby(dt);
            if (Panel != null && Panel.Lost(Player.HeadAt, Player.Forward)) Panel.PlaceBefore(Player.HeadAt, Player.Forward, 1.5f);
            if (HasPlace && (Panel == null || Online.Active)) Script?.Step(dt);   // panel zatrzymuje przebieg poziomu tylko w grze solo
            Point(); if (Player.Sample.Left.MenuDown || Player.Sample.Left.SecondaryDown) { if (Panel != null) Close(); else Pause(); }
            if (Player.Sample.Right.PrimaryDown) Player.TorchOn = !Player.TorchOn;
            if (HasPlace && Panel == null && !Player.Frozen) CheckDoors();
        }
        void CheckDoors()
        {
            var me = Player.Motor.Position; doors.Tick(clock, me, portals);
            for (int i = 0; i < portals.Length; i++) { var p = portals[i]; if (!p.Zone.Contains(me)) continue; if (doors.Blocks(p.Target, clock)) { Toast(doors.Message(clock), .4f); continue; } if (p.Target == "staff") { if (!Online.Room.MayEnterStaff) { Toast("Staff only. Ask the game owner for an invite."); continue; } Toast("Welcome to the staff room"); } Script?.Door(i); _ = Go(p.Target, Level.Layout.Portals[i].Spawn); return; }
        }
        void Point()
        {
            bool any = false;
            for (int i = 0; i < 2; i++)
            {
                bool down = Player.Sample.Hand(i).Trigger > .6f, click = down && !wasTrigger[i]; wasTrigger[i] = down; lasers[i].Visible = false; var (from, dir) = Player.Laser(i); bool over; Vector3 at; if (Admin.Point(i, from, dir, click, out at, out over)) { } else if (Panel != null ? !Panel.Point(from, dir, click && guard <= 0, out at, out over) : Script == null || !HasPlace || !Script.Point(from, dir, click && guard <= 0, out at, out over)) continue; any = true; if (click) Audio.Play("click", at, .6f);
                if (at.DistanceTo(from) < .05f) continue; lasers[i].Visible = true; lasers[i].GlobalTransform = new Transform3D(new Basis(Convert.Look(at - from, Mathf.Abs(dir.Y) > .95f ? Vector3.Right : Vector3.Up)) * Basis.FromScale(new Vector3(.004f, .004f, at.DistanceTo(from))), (from + at) / 2); lasers[i].SetInstanceShaderParameter("color", over ? new Color(1, .5f, .1f) : new Color(1, 1, 1, .5f));
            }
            if (!any && Panel == null) Script?.PointLost(); if (!any) Admin.PointLost();
        }
        public void Close() { Panel?.QueueFree(); Panel = null; onlinePage = accountPage = false; Script?.Covered(false); }
        /// <param name="stay">Odświeżenie otwartego panelu: zostaje w tym samym miejscu.</param>
        public Panel Open(float w, float h, bool stay = false) { Transform3D? at = stay ? Panel?.GlobalTransform : null; Close(); if (at == null) guard = .25f; Script?.Covered(true); Panel = Panel.Create(Mats, this, w, h, new Color(.05f, .04f, .07f, .94f)); if (at is { } t) Panel.GlobalTransform = t; else Panel.PlaceBefore(Player.HeadAt, Player.Forward, 1.5f); return Panel; }
        public void Title()
        {
            var p = Open(1.25f, 1.24f); p.Text("BagaBoo", 0, .495f, .17f, new Color(1, .5f, .12f)); p.Text("Preview", 0, .35f, .04f, new Color(.7f, .66f, .74f));
            p.AddButton("Play solo as Guest", 0, .23f, .85f, .13f, () => { Persist(); Close(); }); p.AddButton("Play online", 0, .08f, .85f, .13f, () => Friends()); p.AddButton("Choose a place", 0, -.07f, .85f, .13f, () => Places(0)); LanguageButton(p, -.22f, .85f); p.Text("Push off the ground with your hands to move.\nRight stick looks around. A = lamp, Y or Menu = this panel.", 0, -.45f, .036f, new Color(.8f, .78f, .84f), HorizontalAlignment.Center, 1.17f);
        }
        void Pause()
        {
            var p = Open(1.0f, 1.14f); p.Text(Data.Levels.FirstOrDefault(l => l.Id == LevelId)?.Name ?? "BagaBoo", 0, .47f, .07f, Colors.White); p.AddButton("Continue", 0, .33f, .75f, .12f, Close); p.AddButton("Back to Lobby", 0, .19f, .75f, .12f, () => Travel("lobby"), LevelId != "lobby"); p.AddButton("Choose a place", 0, .05f, .75f, .12f, () => Places(0)); p.AddButton(Online.Active ? "Room " + Online.Room.Code : "Play online", 0, -.09f, .75f, .12f, () => Friends());
            p.AddButton(Player.Motor.SnapTurn ? "Turning: snap" : "Turning: smooth", 0, -.23f, .75f, .12f, () => { Player.Motor.SnapTurn = !Player.Motor.SnapTurn; Pause(); }); LanguageButton(p, -.37f, .75f);
        }
        /// <summary>Słowo Language zostaje po angielsku w każdym języku, żeby dało się wrócić z języka, którego się nie zna.</summary>
        void LanguageButton(Panel p, float y, float w) => p.AddButton("Language: " + Say.Now.Name, 0, y, w, .12f, () => Languages());
        void Languages(bool stay = false)
        {
            var p = Open(1.0f, 1.14f, stay); p.Text("Language", 0, .47f, .07f, new Color(1, .5f, .12f)); for (int i = 0; i < Lang.Ids.Length; i++) { string id = Lang.Ids[i]; p.AddButton(Say.Get(id).Name, 0, .345f - i * .115f, .75f, .1f, () => Speak(id), true, id == Say.Now.Id); }
            p.AddButton("Back", 0, -.48f, .4f, .1f, Pause);
        }
        void Speak(string id) { Say.Use(id); Save["lang"] = Say.Now.Id; Persist(); Script?.Reworded(); if (Panel != null) Languages(true); }
        public void Show(string page) { if (page == "online") Friends(); else if (page == "account") AccountPanel(); else if (page == "password") Type("Password", "secret", 100, true, _ => { }); else if (page == "keys") Ask("Room code", "AB7", 12, _ => { }); else if (page == "pause") Pause(); else if (page == "places") Places(0); else if (page == "languages") Languages(); else if (page.StartsWith("lang-")) Speak(page.Substring(5)); else Title(); }
        // ---------- GRA RAZEM ----------
        bool onlinePage; string code = ""; int friendsPage;
        /// <summary>Stan pokoju się zmienił: odświeżamy panel, jeśli jest otwarty.</summary>
        public void OnlineChanged() { if (onlinePage && Panel != null) Friends(true); }
        void Friends(bool stay = false)
        {
            var r = Online.Room; var grey = new Color(.8f, .78f, .84f); var p = Open(1.5f, 1.15f, stay); onlinePage = true; p.Text(Online.Active ? "Room " + r.Code : "Play online", 0, .49f, .075f, new Color(1, .5f, .12f)); p.Text(r.Status, 0, .405f, .034f, grey, HorizontalAlignment.Center, 1.4f);
            if (!Online.Active)
            {
                bool free = !r.Busy && !r.Migrating; p.AddButton("Name: " + Nick, -.36f, .28f, .68f, .12f, () => Ask("Your name", Nick, 16, n => { if (n.Length == 0) return; Profile()["name"] = n; Persist(); Friends(); }), free && Account.Nick == null); p.AddButton("Room code: " + (code == "" ? "..." : code), .36f, .28f, .68f, .12f, () => Ask("Room code", code, 12, c => { code = Room.CleanCode(c); Friends(); }), free);
                p.AddButton("Create room", -.36f, .12f, .68f, .13f, () => r.Host(code == "" ? code = NewCode() : code), free); p.AddButton("Join room", .36f, .12f, .68f, .13f, () => r.Join(code), free && code != ""); if (!free) p.AddButton("Cancel", 0, -.03f, .5f, .11f, () => r.Leave());
                p.Text("One player creates a room and tells the others its code. Up to 30 players.", 0, -.14f, .034f, grey, HorizontalAlignment.Center, 1.4f); p.Text("Fur color", 0, -.23f, .036f, grey);
                for (int i = 0; i < Furs.Length; i++) { string c = Furs[i]; p.AddSwatch(Color.FromHtml(c), -.605f + i * .11f, -.32f, .095f, () => { Profile()["color"] = c; Player.Body.SetFur(Fur()); Persist(); Friends(); }); }
            }
            else
            {
                float y = .30f; p.Text(Nick + " (you)" + (r.Mode == Room.Modes.Host ? ", host" : ""), -.68f, y, .042f, Colors.White, HorizontalAlignment.Left);
                const int per = 8; var all = r.Players.Values.OrderByDescending(q => q.Place == Place).ToArray(); int pages = Math.Max(1, (all.Length + per - 1) / per); friendsPage = Math.Min(friendsPage, pages - 1);
                foreach (var q in all.Skip(friendsPage * per).Take(per)) { y -= .073f; int s = q.Slot; p.Text(q.Name + (q.Rank == BagaBoo.Core.Net.Rank.Admin ? ", admin" : "") + (q.IsHost ? ", host" : ""), -.68f, y, .042f, q.Place == Place ? Colors.White : grey, HorizontalAlignment.Left); var (label, can) = InviteState(q); p.AddButton(label, .13f, y, .22f, .062f, () => { r.Call(s, LevelId, Shared); Friends(true); }, can); p.AddButton(q.Muted ? "Unmute" : "Mute", .365f, y, .22f, .062f, () => { r.Mute(s); Friends(true); }, true, q.Muted); p.AddButton("More", .6f, y, .22f, .062f, () => PlayerPage(s)); }
                if (pages > 1) { p.AddButton("<", -.14f, -.375f, .14f, .07f, () => { friendsPage--; Friends(true); }, friendsPage > 0); p.Text($"{friendsPage + 1} / {pages}", 0, -.375f, .036f, grey); p.AddButton(">", .14f, -.375f, .14f, .07f, () => { friendsPage++; Friends(true); }, friendsPage < pages - 1); }
                p.AddButton(Online.Talk.MicOn ? "Microphone: on" : "Microphone: off", -.45f, -.47f, .52f, .11f, () => { Online.Talk.MicOn = !Online.Talk.MicOn; Friends(true); }, true, Online.Talk.MicOn); p.AddButton("Leave room", .1f, -.47f, .46f, .11f, () => r.Leave()); if (r.Mode == Room.Modes.Host && r.Reports.Count > 0) p.AddButton("Reports: " + r.Reports.Count, .55f, -.47f, .36f, .11f, ShowReports);
            }
            if (!Online.Active) { p.AddButton("Close", -.3f, -.47f, .5f, .11f, Close); p.AddButton(Account.Nick == null ? "Sign in" : "Account: " + Account.Nick, .3f, -.47f, .56f, .11f, () => AccountPanel()); } else p.AddButton("X", .69f, .5f, .1f, .09f, Close);
        }
        static string NewCode() { const string a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; return new string(Enumerable.Range(0, 5).Select(_ => a[Random.Shared.Next(a.Length)]).ToArray()); }
        void Reasons(int slot) { if (!Online.Room.Players.TryGetValue(slot, out var q)) return; var p = Open(1.0f, .8f); p.Text("Report " + q.Name, 0, .31f, .06f, Colors.White); string[] why = { "Rude language", "Cheating", "Annoying others" }; for (int i = 0; i < why.Length; i++) { string w = why[i]; p.AddButton(w, 0, .16f - i * .14f, .75f, .12f, () => { Online.Room.SendReport(slot, w); Friends(); }); } p.AddButton("Back", 0, -.31f, .4f, .11f, () => Friends()); }
        void ShowReports() { var p = Open(1.4f, .95f); p.Text("Reports", 0, .39f, .07f, Colors.White); var l = Online.Room.Reports; for (int i = 0; i < 8 && i < l.Count; i++) { var r = l[l.Count - 1 - i]; p.Text($"{r.At:HH:mm}  {r.Target}: {r.Reason} (from {r.From})", -.64f, .28f - i * .075f, .038f, Colors.White, HorizontalAlignment.Left); } p.AddButton("Back", 0, -.39f, .4f, .11f, () => Friends()); }
        /// <summary>Klawiatura w świecie: litery, cyfry, myślnik i podkreślenie, tak jak nicki i kody w oryginale.</summary>
        void Ask(string title, string text, int max, Action<string> done, bool stay = false)
        {
            var p = Open(1.5f, .95f, stay); p.Text(title, 0, .39f, .055f, new Color(1, .5f, .12f)); p.Text(text + "_", 0, .28f, .08f, Colors.White); string[] rows = { "1234567890", "QWERTYUIOP", "ASDFGHJKL-", "ZXCVBNM_" }; bool lower = max == 16 && text.Length > 0;
            for (int j = 0; j < rows.Length; j++) for (int i = 0; i < rows[j].Length; i++) { string k = rows[j][i].ToString(); if (lower) k = k.ToLowerInvariant(); p.AddButton(k, -.63f + i * .14f, .13f - j * .13f, .125f, .115f, () => Ask(title, text.Length < max ? text + k : text, max, done, true)); }
            p.AddButton("Delete", .57f, -.26f, .24f, .115f, () => Ask(title, text.Length > 0 ? text.Substring(0, text.Length - 1) : "", max, done, true)); p.AddButton("OK", -.2f, -.40f, .36f, .11f, () => done(text)); p.AddButton("Cancel", .2f, -.40f, .36f, .11f, () => Friends());
        }
        void Places(int page)
        {
            var all = Data.Playable.Where(l => !l.Hidden && (l.Id != "staff" || Online.Room.MayEnterStaff)).ToArray(); const int per = 12; var p = Open(1.5f, 1.1f); p.Text("Choose a place", 0, .46f, .07f, new Color(1, .5f, .12f));
            for (int i = 0; i < per && page * per + i < all.Length; i++) { var l = all[page * per + i]; p.AddButton(l.Name, -.47f + (i % 3) * .47f, .32f - i / 3 * .16f, .45f, .13f, () => Travel(l.Id)); }
            p.AddButton("<", -.5f, -.44f, .2f, .12f, () => Places(page - 1), page > 0); p.AddButton("Close", 0, -.44f, .4f, .12f, Close); p.AddButton(">", .5f, -.44f, .2f, .12f, () => Places(page + 1), (page + 1) * per < all.Length);
        }
        public void Persist() { try { store.Save(Save); } catch (System.IO.IOException e) { Toast("Saving failed: " + e.GetType().Name); } }
        public override void _Notification(int what) { if ((what == NotificationApplicationPaused || what == NotificationWMCloseRequest) && Save != null) Persist(); }
    }
}
