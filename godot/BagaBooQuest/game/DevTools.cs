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
        public static bool Start(GameRoot root) { if (Arg("xrtest") != null) { _ = XrTest(root); return true; } if (Arg("shot") == null) return false; _ = Shots(root); return true; }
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
        static async Task Shots(GameRoot root)
        {
            try
            {
                foreach (var job in Arg("shot").Split(';'))   // poziom:plik:x,y,z,yaw,pitch
                {
                    var q = job.Split(':'); if (root.LevelId != q[0]) { ulong t0 = Time.GetTicksMsec(); await root.Go(q[0], null, true); root.Close(); GD.Print($"{q[0]}: wczytanie {Time.GetTicksMsec() - t0} ms"); }
                    if (q.Length > 2 && q[2] != "") { var c = q[2].Split(',').Select(v => float.Parse(v, CultureInfo.InvariantCulture)).ToArray(); root.Player.Motor.Level.Bounds = new Box(-9999, -9999, -9999, 9999, 9999, 9999); root.Player.Input = new StillInput(); root.Player.Frozen = true; root.Player.InHeadset = true; root.Player.Body.Visible = Arg("body") != null; root.Player.Eyes.TopLevel = true; root.Player.Eyes.GlobalTransform = new Transform3D(new Basis(Convert.Turn(c.Length > 4 ? c[4] : 0, c.Length > 3 ? c[3] : 0, 0)), new Vector3(c[0], c[1], c[2])); if (Arg("body") != null) root.Player.Eyes.CullMask = 0xFFFFF; }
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
