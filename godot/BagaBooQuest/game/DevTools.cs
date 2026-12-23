using System;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using BagaBoo.Core;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>
    /// Zrzuty ekranu i przebiegi testowe na komputerze: godot --path godot/BagaBooQuest -- level=maze shot=/tmp/a.png cam=x,y,z,yaw,pitch [body=1] [save=katalog]
    /// Na goglach wyłączone.
    /// </summary>
    public static class DevTools
    {
        static string Arg(string name) => OS.HasFeature("android") ? null : OS.GetCmdlineUserArgs().FirstOrDefault(a => a.StartsWith(name + "="))?.Substring(name.Length + 1);
        public static string SaveDir => Arg("save");
        /// <summary>Własny serwer sygnalizacyjny do testów gry razem na jednym komputerze.</summary>
        public static string Server => Arg("server");
        public static bool Start(GameRoot root) { if (Arg("net") != null) { _ = NetTest(root); return true; } if (Arg("xrtest") != null) { _ = XrTest(root); return true; } if (Arg("tour") != null) { _ = Tour(root); return true; } if (Arg("shot") == null) return false; _ = Shots(root); return true; }
        /// <summary>
        /// Próba gry razem na kilku procesach: net=host|guest name=.. room=.. server=ws://.. [shot=plik] [quit=sekundy]. Gospodarz czeka na gości (guests=N), prowadzi ich do The Maze i wychodzi.
        /// </summary>
        static async Task NetTest(GameRoot root)
        {
            var clock = System.Diagnostics.Stopwatch.StartNew(); string name = Arg("name"); void Log(string t) => GD.Print($"NET {name} {clock.Elapsed.TotalSeconds:0.0}s {t}"); async Task Frame() => await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame);
            async Task<bool> Until(string what, Func<bool> ok, double limit) { double end = clock.Elapsed.TotalSeconds + limit; while (!ok()) { if (clock.Elapsed.TotalSeconds > end) { Log("FAIL " + what + " | " + root.Online.Room.Status); return false; } await Frame(); } Log("PASS " + what); return true; }
            try
            {
                var r = root.Online.Room; root.Save["game"] = new Newtonsoft.Json.Linq.JObject { ["profile"] = new Newtonsoft.Json.Linq.JObject { ["name"] = name, ["color"] = Arg("color") ?? "#f07818" } }; int want = int.Parse(Arg("guests") ?? "1"); bool host = Arg("net") == "host"; await root.Go("lobby", null, true); root.Close();
                float phase = 0; _ = Speak(); async Task Speak() { while (GodotObject.IsInstanceValid(root)) { await Frame(); if (root.Online.Active && host) for (int i = 0; i < 960; i++) root.Online.Talk.Push(Mathf.Sin(phase += .05f) * .3f); } }
                if (host) { root.Player.MoveTo(new BagaBoo.Core.Vec3d(0, 1.3, -2.2)); root.Player.Motor.FaceWorldYaw(Math.PI); r.Host(Arg("room")); if (!await Until("pokój utworzony", () => r.Mode == BagaBoo.Core.Net.Room.Modes.Host, 12)) return; }
                else { double next = 0; if (!await Until("dołączenie", () => { if (!r.Busy && r.Mode == BagaBoo.Core.Net.Room.Modes.Solo && clock.Elapsed.TotalSeconds > next) { next = clock.Elapsed.TotalSeconds + 2; r.Join(Arg("room")); } return r.Mode == BagaBoo.Core.Net.Room.Modes.Guest; }, 40)) return; }
                await Until("wszyscy widoczni i ich pozy", () => r.Players.Count == want && r.Players.Values.All(p => p.State != null && p.Place == "lobby"), 40); Log("gracze: " + string.Join(", ", r.Players.Values.Select(p => $"{p.Slot}={p.Name} ({p.State?.Head.X:0.0}, {p.State?.Head.Z:0.0})")));
                if (Arg("photo") is string file) { for (int i = 0; i < 4; i++) await Frame(); await root.ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw); root.GetViewport().GetTexture().GetImage().SavePng(file); }
                if (!host) await Until("głos gospodarza", () => root.Online.Talk.HeardFrames > 10, 20);
                if (host) { double at = clock.Elapsed.TotalSeconds + 7; await Until("czekam", () => clock.Elapsed.TotalSeconds > at, 12); root.Travel(Arg("place") ?? "maze"); }
                else { await Until("zaproszenie", () => root.Online.Inviting, 40); root.Online.Accept(); }
                await Until("wspólne miejsce", () => root.HasPlace && root.Place.StartsWith(Arg("place") ?? "maze-") && r.Players.Values.All(p => p.Place == root.Place), 60); Log("miejsce " + root.Place);
                if (Arg("place") == "lasttile") { Hud H() => root.Player.Eyes.GetNodeOrNull<Hud>("Hud"); await Until("wspólna runda", () => H()?.Text.Contains("Tiles left") == true && H().Text.Contains("Alive: " + (want + 1)), 25); Log(H().Text); }
                if (host) { double at = clock.Elapsed.TotalSeconds + 3; await Until("gospodarz wychodzi", () => clock.Elapsed.TotalSeconds > at, 6); r.Leave(); for (at = clock.Elapsed.TotalSeconds + 1; clock.Elapsed.TotalSeconds < at;) await Frame(); }
                else { await Until("zmiana gospodarza", () => r.Players.Count == want - 1 && !r.Migrating && r.Mode != BagaBoo.Core.Net.Room.Modes.Solo, 45); Log("rola " + r.Mode + ", graczy " + (r.Players.Count + 1)); double at = clock.Elapsed.TotalSeconds + 10; while (clock.Elapsed.TotalSeconds < at) await Frame(); }
            }
            catch (Exception e) { GD.PrintErr(e.ToString()); }
            finally { root.GetTree().Quit(); }
        }
        /// <summary>Sesja VR w symulatorze OpenXR: xrtest=1 wypisuje widoki i stan śledzenia.</summary>
        static async Task XrTest(GameRoot root)
        {
            try
            {
                await root.Go("lobby", null, true); root.Close(); ulong t0 = Time.GetTicksMsec(); int frames = 0; while (Time.GetTicksMsec() - t0 < 9000 || frames < 4) { await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame); frames++; }
                var s = root.Player.Sample; var xr = (OpenXRInterface)XRServer.FindInterface("OpenXR"); GD.Print($"XRTEST gogle={root.Player.InHeadset} widoki={xr.GetViewCount()} rozmiar={xr.GetRenderTargetSize()} klatki={frames}");
                GD.Print($"XRTEST głowa={s.Head} lewa={s.Left.Tracked} {s.Left.Position} prawa={s.Right.Tracked} {s.Right.Position} spusty={s.Left.Trigger}/{s.Right.Trigger} gracz={root.Player.HeadAt}");
            }
            catch (Exception e) { GD.PrintErr(e.ToString()); }
            root.GetTree().Quit();
        }
        /// <summary>Przebieg trybów bez gogli: tour=poziom:sekundy[:plik][:x,y,z,yaw];... speed=N przyspiesza czas. Wypisuje stan co 2 s gry.</summary>
        static async Task Tour(GameRoot root)
        {
            try
            {
                Engine.TimeScale = double.Parse(Arg("speed") ?? "1", CultureInfo.InvariantCulture);
                ModeLevel.SkipIntro = Arg("intro") == null; foreach (var job in Arg("tour").Split(';'))
                {
                    var q = job.Split(':'); RenderingServer.RenderLoopEnabled = false; await root.Go(q[0], null, true); root.Close();
                    if (q.Length > 3 && q[3] == "play") { double left = double.Parse(q[1], CultureInfo.InvariantCulture), wait = 0; string last = ""; for (double at = 0; at < left;) { await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame); at += root.GetProcessDeltaTime(); if (string.IsNullOrEmpty(root.LevelId)) continue; if (root.LevelId != q[0]) { GD.Print($"TOUR {q[0]} WYJŚCIE do {root.LevelId} po {at:0.0}s, zapis {root.Save.ToString(Newtonsoft.Json.Formatting.None)}"); break; } if ((wait -= root.GetProcessDeltaTime()) > 0) continue; wait = .7; var s = root.ScriptNode<HuntLevel>()?.Play(at > 25); if (s != last && s != null) GD.Print($"TOUR {q[0]} {at:0.0}s {last = s}"); } continue; }
                    if (q.Length > 3 && q[3] != "mob") { var c = q[3].Split(',').Select(v => double.Parse(v, CultureInfo.InvariantCulture)).ToArray(); root.Player.MoveTo(new BagaBoo.Core.Vec3d(c[0], c[1], c[2])); root.Player.Motor.FaceWorldYaw(c[3] * Math.PI / 180); }
                    RenderingServer.RenderLoopEnabled = false; double t = 0, end = double.Parse(q[1], CultureInfo.InvariantCulture), next = 0; while (t < end) { await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame); t += Math.Min(root.GetProcessDeltaTime(), .1); if (t < next) continue; next += 2; var p = root.Player.Motor.Position; GD.Print($"TOUR {q[0]} {t:0.0}s ({p.X:0.0}, {p.Y:0.0}, {p.Z:0.0}) {root.Player.Eyes.GetNodeOrNull<Hud>("Hud")?.Text}"); }
                    if (q.Length > 3 && q[3] == "mob") { root.ScriptNode<HuntLevel>()?.Meet(); await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame); } RenderingServer.RenderLoopEnabled = true; if (Arg("press") is string press) foreach (var b in press.Split(',')) { await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame); await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame); if (root.ScriptNode<HallLevel>()?.Press(b) == false) GD.Print("TOUR brak przycisku " + b); if (b == "enter") { for (double w = 0; w < 6; w += root.GetProcessDeltaTime()) await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame); GD.Print($"TOUR po wejściu: {root.LevelId}, trudność {BagaBoo.Core.Rules.Difficulty.For(root.Save, root.LevelId).Name}, mutator {root.Visit.Mutator?.Name ?? "brak"}, dzienny {root.DailyDate ?? "nie"}, układ {root.Place}"); } } if (q.Length > 2 && q[2] != "") { for (int i = 0; i < 2; i++) await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame); await root.ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw); GD.Print($"TOUR {q[0]} rysowań {RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.TotalDrawCallsInFrame)}, trójkątów {RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.TotalPrimitivesInFrame)}"); root.GetViewport().GetTexture().GetImage().SavePng(q[2]); }
                }
            }
            catch (Exception e) { GD.PrintErr(e.ToString()); }
            root.GetTree().Quit();
        }
        static async Task Shots(GameRoot root)
        {
            try
            {
                foreach (var job in Arg("shot").Split(';'))   // poziom:plik:x,y,z,yaw,pitch[:panel]
                {
                    var q = job.Split(':'); if (string.IsNullOrEmpty(root.LevelId)) continue; if (root.LevelId != q[0]) { ulong t0 = Time.GetTicksMsec(); await root.Go(q[0], null, true); root.Close(); GD.Print($"{q[0]}: wczytanie {Time.GetTicksMsec() - t0} ms"); }
                    if (q.Length > 2 && q[2] != "") { var c = q[2].Split(',').Select(v => float.Parse(v, CultureInfo.InvariantCulture)).ToArray(); root.Player.Motor.Level.Bounds = new Box(-9999, -9999, -9999, 9999, 9999, 9999); root.Player.Input = new StillInput(); root.Player.Frozen = true; root.Player.InHeadset = true; root.Player.Body.Visible = Arg("body") != null; root.Player.Eyes.TopLevel = true; root.Player.Eyes.GlobalTransform = new Transform3D(new Basis(Convert.Turn(c.Length > 4 ? c[4] : 0, c.Length > 3 ? c[3] : 0, 0)), new Vector3(c[0], c[1], c[2])); if (Arg("body") != null) root.Player.Eyes.CullMask = 0xFFFFF; }
                    if (q.Length > 3) root.Show(q[3]);
                    for (int i = 0; i < 8; i++) await root.ToSignal(root.GetTree(), SceneTree.SignalName.ProcessFrame);
                    await root.ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw); root.GetViewport().GetTexture().GetImage().SavePng(q[1]);
                    GD.Print($"{q[0]}: wywołania {Performance.GetMonitor(Performance.Monitor.RenderTotalDrawCallsInFrame)}, trójkąty {Performance.GetMonitor(Performance.Monitor.RenderTotalPrimitivesInFrame)}");
                }
            }
            catch (Exception e) { GD.PrintErr(e.ToString()); }
            root.GetTree().Quit();
        }
    }
}
