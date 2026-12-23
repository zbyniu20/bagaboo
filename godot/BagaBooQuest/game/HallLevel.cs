using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core;
using BagaBoo.Core.Rules;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Sale Levels i BagaBoo Games: terminale z wyborem miejsca, trudności, Daily Run i mutatora (levels/levels.js, levels/games.js).</summary>
    public sealed partial class HallLevel : LevelScript
    {
        static readonly string[] Near = { "9.0 m", "7.2 m", "5.1 m", "3.4 m", "1.9 m", "0.6 m" }, Threats = { "", "FAINT", "LOW", "HIGH", "SEVERE", "LETHAL" }, Whispers = { "LISTEN.", "STILL THERE?", "NOT THAT ONE.", "BEHIND YOU.", "I CAN HEAR YOU BREATHE.", "CHOOSE.", "HE IS WATCHING THE DOOR." };
        const string Ticker = "THEY ARE WATCHING YOU  *  NO ONE CAME BACK  *  DO NOT LOOK BEHIND YOU  *  IT HEARS EVERY STEP  *  TURN BACK NOW  *  "; const float W = 1152, H = 720;
        static string picked = "maze"; static readonly Dictionary<string, string> pickedMode = new Dictionary<string, string>(); static string wing = "race"; static int knocks;   // wybór przeżywa przejścia
        TerminalScreen desk, wall; bool games, leaving, scared; float time, black; int dread = 1; Halls halls; Halls.Entry[] list;

        protected override void Begin(LevelView view)
        {
            games = view.Layout.Id == "games"; halls = Root.Halls; list = games ? halls.Modes.ToArray() : halls.Open(DateTime.UtcNow).ToArray(); if (!games && list.All(l => l.Target != picked)) picked = "maze"; desk = TerminalScreen.Create(this, (int)W, (int)H, games ? DrawModes : DrawLevels, true);
            for (int k = 0; k < (games ? 6 : 5); k++)
            {
                float turn = games ? k * Mathf.Pi / 3 : 0; var at = games ? new Vector3(5 * Mathf.Sin(turn), 0, 5 * Mathf.Cos(turn)) : new Vector3(-8 + 4 * k, 0, -5); var stand = new Transform3D(new Basis(Vector3.Up, turn), at); desk.Place(this, stand * new Transform3D(new Basis(Vector3.Right, -.5f), new Vector3(0, .886f, .131f)), .96f, .6f);
            }
            if (games) return; wall = TerminalScreen.Create(this, 1280, 720, DrawWall, false); for (int k = 0; k < 5; k++) wall.Place(this, new Transform3D(Basis.Identity, new Vector3(-8 + 4 * k, 3, -6.91f)), 3.6f, 2.025f);
        }
        Halls.Entry Now => games ? list.FirstOrDefault(m => m.Wing == wing && pickedMode.TryGetValue(wing, out var t) && m.Target == t) ?? list.First(m => m.Wing == wing) : list.First(l => l.Target == picked);
        public override void Reworded() => Changed();
        void Changed() { desk.Refresh(); wall?.Refresh(); }

        public override void Step(float dt)
        {
            time += dt; int d = Mathf.Min(5, 1 + (int)(time / 12)); if (d != dread && black <= 0) { dread = d; if (d == 5 && !scared) { scared = true; black = 2.6f; Root.Audio.Play("whisper", Root.Player.HeadAt, .7f, .7f); } desk.Refresh(); }
            if (black > 0) { black -= dt; if (black <= 0) { time = 24; dread = 3; } desk.Refresh(); }
        }
        public override bool Point(Vector3 from, Vector3 dir, bool click, out Vector3 at, out bool over) => desk.Point(from, dir, click, out at, out over);
        public override void PointLost() => desk.Leave();
        public bool Press(string id) => desk.Press(id);

        void Enter()
        {
            var e = Now; if (leaving) return; if (e.Secret) { knocks++; Root.Audio.Play("crash", new Vector3(0, 1.6f, -6.5f)); Root.Toast(knocks == 1 ? "Something knocked back." : knocks == 2 ? "I told you." : "It is already open."); if (knocks == 1) Root.Audio.Play("whisper", new Vector3(0, 1.6f, -6.5f)); if (knocks == 2) Root.Scare(); return; }
            if (!Playable(e.Target)) { Root.Toast("This place is still being rebuilt for Quest."); return; } leaving = true; Root.Toast(games ? e.Label.Substring(0, 1) + e.Label.Substring(1).ToLowerInvariant() : e.Message); if (!games) Root.Audio.Play("creak", new Vector3(0, 2, -6)); Root.Travel(e.Target);
        }

        // ---------- ekrany ----------
        static void Back(TerminalScreen s, float w, float h) { s.Fill(0, 0, w, h, new Color("0b0604")); for (int i = 0; i < 5; i++) s.Fill(w * .08f * i, 0, w * (1 - .16f * i), h * (.62f - .11f * i), new Color(.45f, .16f, .10f, .055f)); }
        void Head(TerminalScreen s, string title)
        {
            Back(s, W, H); s.Fill(0, 46, W, 2, TerminalScreen.Dark); s.Text("BAGABOO", 30, 24, 30, TerminalScreen.Blood); s.Text("VISITOR TERMINAL // " + title + " // 03:07", 150, 24, 24, TerminalScreen.Dim); s.Text("PRESENCE BEHIND TERMINAL", W - 104, 24, 22, TerminalScreen.Dim, 2); s.Text(Near[dread], W - 30, 24, 26, TerminalScreen.Blood, 2);
            Figure(s);
        }
        /// <summary>Postać w szkle: z czasem podchodzi bliżej.</summary>
        void Figure(TerminalScreen s)
        {
            float k = (.5f + dread * .13f) * 1.15f, x = W * .58f, y = H + 20; var c = new Color(0, 0, 0, .16f + dread * .08f); Vector2 P(float a, float b) => new Vector2(x + a * k, y + b * k); s.Shape(c, P(-144, 0), P(-120, -96), P(-70, -146), P(-24, -160), P(-22, -196), P(22, -196), P(24, -160), P(70, -146), P(120, -96), P(144, 0)); s.Shape(c, Enumerable.Range(0, 18).Select(i => P(Mathf.Cos(i * Mathf.Tau / 18) * 56, -256 + Mathf.Sin(i * Mathf.Tau / 18) * 70)).ToArray());
            if (dread < 3) return; var e = new Color(1, .96f, .9f, dread >= 4 ? .7f : .22f); s.Disc(x - 22 * k, y - 248 * k, 6 * k, e); s.Disc(x + 22 * k, y - 248 * k, 6 * k, e);
        }
        void Foot(TerminalScreen s)
        {
            s.Fill(0, 686, W, 2, TerminalScreen.Dark); s.Text(Ticker, 14, 703, 22, new Color("b0261a")); if (black <= 0) return; float a = Mathf.Clamp(Mathf.Min(black / .5f, (3.2f - black) / .6f), 0, 1); s.Fill(0, 0, W, H, new Color(.01f, .008f, .004f, a)); foreach (int q in new[] { -1, 1 }) { s.Disc(W / 2 + q * 70, H / 2 - 40, 28, new Color(1, .96f, .9f, a)); s.Disc(W / 2 + q * 70, H / 2 - 40, 8, new Color(0, 0, 0, a)); } s.Text("I SEE YOU.", W / 2, H / 2 + 50, 62, new Color(TerminalScreen.Bone, a), 1, TerminalScreen.Serif);
        }
        void DrawLevels(TerminalScreen s)
        {
            Head(s, "LEVEL ACCESS"); var e = Now; float row = Mathf.Min(27, 500f / list.Length); s.Text("> SELECT A DOOR_", 30, 58, 21, TerminalScreen.Dim);
            for (int i = 0; i < list.Length; i++)
            {
                var l = list[i]; float y = 70 + i * row, cy = y + row / 2 - 1; bool on = l == e, hot = s.Hot("row" + i), ready = l.Secret || Playable(l.Target); if (on || hot) s.Fill(10, y, W - 20, row - 3, new Color(1, .23f, .16f, on ? .22f : .10f)); if (on) s.Frame(10, y, W - 20, row - 3, new Color(1, .23f, .16f, .5f), 1);
                var c = on || hot ? new Color("f4e8d2") : !ready ? new Color("6f5d4c") : TerminalScreen.Grey; if (on) s.Text(">", 28, cy, 34, TerminalScreen.Blood); s.Text((i + 1).ToString("00"), 62, cy, 30, c); s.Text(l.Label, 118, cy, 34, c); s.Text(ready ? l.Type : "COMING SOON", 620, cy, 25, on ? TerminalScreen.Amber : TerminalScreen.Dim);
                for (int k = 0; k < 5; k++) { if (l.Secret) s.Text("?", W - 150 + k * 26, cy, 28, TerminalScreen.Blood); else s.Fill(W - 152 + k * 26, cy - 8, 20, 15, k < l.Threat ? TerminalScreen.Blood : new Color("3a1a16")); } string t = l.Target; int n = i; s.Button("row" + n, 10, y, W - 20, row - 1, () => { picked = list[n].Target; Changed(); });
            }
            s.Fill(0, 574, W, 2, TerminalScreen.Dark); string date = Daily.Date(DateTime.UtcNow);
            if (e.Secret) { s.Text(knocks == 0 ? "THIS DOOR HAS NO DIFFICULTY." : knocks == 1 ? "SOMETHING KNOCKED BACK." : knocks == 2 ? "I TOLD YOU." : "IT IS ALREADY OPEN.", 14, 600, 24, new Color("ff6a52")); s.Text("BEST TIMES", 14, 634, 19, TerminalScreen.Dim); s.Text("1. --:--   2. --:--   3. --:--", 14, 662, 23, TerminalScreen.Dim); }
            else
            {
                var df = Difficulty.For(Root.Save, e.Target); int k = 0; foreach (var (d, c) in new[] { (Difficulty.Easy, new Color("7fc47f")), (Difficulty.Normal, new Color("ffd27a")), (Difficulty.Nightmare, new Color("ff4a3a")) }) { var id = d.Id; s.Key("diff-" + id, d.Name.ToUpperInvariant(), 14 + 208 * k++, 582, 200, 34, 24, c, d == df, () => { Difficulty.Set(Root.Save, e.Target, id); Root.Persist(); }); }
                bool can = Daily.Levels.Contains(e.Target), today = can && df != Difficulty.Easy && Daily.On(Root.Save, e.Target);
                if (can) s.Key("daily", df == Difficulty.Easy ? "DAILY RUN: not ranked" : today ? "DAILY RUN: ON " + date : "DAILY RUN: off", 660, 582, W - 674, 34, 23, new Color("7fe8ff"), today, df == Difficulty.Easy ? null : () => { Daily.Set(Root.Save, e.Target, !Daily.On(Root.Save, e.Target)); Root.Persist(); });
                else if (halls.CanMutate(e.Target)) { string m = halls.Mutator(e.Target); s.Key("mut", m == "off" ? "MUTATOR: off" : "MUTATOR: " + (m == "dark" ? "PITCH BLACK" : "RESTLESS") + " (no rewards)", 660, 582, W - 674, 34, 23, m == "loud" ? new Color("ff8a4a") : new Color("7a7aff"), m != "off", () => halls.CycleMutator(e.Target)); }
                Best(s, e.Target, df, today ? date : null, 14, 636);
            }
            bool open = e.Secret || Playable(e.Target); s.Key("enter", e.Secret ? "KNOCK >" : open ? "OPEN THE DOOR >" : "COMING SOON", 600, 624, W - 614, 54, 34, TerminalScreen.Blood, open, open ? Enter : null); Foot(s);
        }
        void Best(TerminalScreen s, string id, Difficulty df, string date, float x, float y)
        {
            s.Text(df == Difficulty.Easy ? "BEST TIMES" : (date != null ? "TODAY'S BEST (" : "BEST TIMES (") + df.Name.ToUpperInvariant() + ")", x, y, 19, TerminalScreen.Dim); if (df == Difficulty.Easy) { s.Text("Easy runs are not ranked.", x, y + 27, 23, TerminalScreen.Dim); return; }
            var top = LevelReward.Top(Root.Save, id, date); if (top.Length == 0) s.Text(date != null ? "Not finished today." : "Not finished yet.", x, y + 27, 23, TerminalScreen.Dim); for (int k = 0; k < 3 && k < top.Length; k++) s.Text((k + 1) + ". " + GameRoot.Clock(top[k]), x + k * 120, y + 27, 23, k == 0 ? TerminalScreen.Gold : new Color("d8c8ac")); if (top.Length > 0) s.Text("Your best ghost runs with you", x + 250, y, 18, new Color("7fe8ff"));
        }
        /// <summary>Karta miejsca: gdzie jesteś, cel, jak grać, na co uważać (core/levelcards.js).</summary>
        void Card(TerminalScreen s, string id, float x, float y, float width, float end, int size, Color accent)
        {
            var c = Root.Data.Raw["cards"][id]; if (c == null) return; var parts = new[] { ("THE PLACE", new[] { (string)c["place"] }), ("YOUR GOAL", new[] { (string)c["goal"] }), ("HOW TO PLAY", c["how"].Select(v => "- " + (string)v).ToArray()), ("WATCH OUT", new[] { (string)c["watch"] }) };
            float High(int z) => parts.Sum(p => z * 1.28f + p.Item2.Sum(l => s.Wrap(l, width, z).Count) * z * .96f); while (size > 16 && y + High(size) > end + size * .3f) size--;   // dłuższe tłumaczenie dostaje mniejsze litery, zamiast się uciąć
            foreach (var (label, lines) in parts) { s.Text(label, x, y, (int)(size * .86f), accent); y += size * .98f; foreach (var l in lines) foreach (var row in s.Wrap(l, width, size)) { s.Row(row, x, y, size, new Color("e0d2b8")); y += size * .96f; } y += size * .3f; }
        }
        void DrawWall(TerminalScreen s)
        {
            var e = Now; Back(s, 1280, 720); s.Frame(10, 10, 1260, 700, new Color("6a1a12"), 6); s.Text(e.Label, 50, 66, 80, new Color("efe3cc"), 0, TerminalScreen.Serif); s.Text(e.Type, 1230, 40, 32, TerminalScreen.Dim, 2); for (int k = 0; k < 5; k++) s.Fill(1060 + k * 34, 60, 28, 18, k < e.Threat ? e.Secret ? TerminalScreen.Bone : TerminalScreen.Blood : new Color("3a1a16")); s.Text(e.Secret ? "UNKNOWN" : Threats[e.Threat], 1230, 102, 28, TerminalScreen.Blood, 2);
            s.Text("\"" + e.Message + "\"", 50, 128, 36, TerminalScreen.Amber, 0, TerminalScreen.Serif); s.Fill(50, 158, 1180, 2, TerminalScreen.Dark); Card(s, e.Secret ? "lab" : e.Target, 50, 188, 1180, 696, 33, TerminalScreen.Amber);
        }
        void DrawModes(TerminalScreen s)
        {
            Head(s, "GAMES ACCESS"); var e = Now; var w = halls.Wings.First(q => q.Id == wing); var hue = new Color(w.Color); int i = 0; foreach (var q in halls.Wings) { string id = q.Id; s.Key("tab-" + id, id.ToUpperInvariant() + " " + list.Count(m => m.Wing == id), 8 + 124 * i++, 58, 118, 40, 24, new Color(q.Color), id == wing, () => wing = id); }
            i = 0; foreach (var m in list.Where(m => m.Wing == wing)) { float y = 110 + i * 46; bool on = m == e, hot = s.Hot("row" + i); if (on || hot) s.Fill(8, y, 372, 42, new Color(1, .23f, .16f, on ? .22f : .10f)); if (on) s.Frame(8, y, 372, 42, hue, 1); s.Text((i + 1).ToString("00"), 26, y + 21, 24, on ? TerminalScreen.Bone : TerminalScreen.Grey); s.Text(m.Label, 62, y + 21, 27, on || hot ? new Color("f4e8d2") : Playable(m.Target) ? TerminalScreen.Grey : new Color("6f5d4c")); string t = m.Target; s.Button("row" + i++, 8, y, 372, 42, () => pickedMode[wing] = t); }
            s.Text(w.Title, 30, 470, 28, hue); s.Text(w.Sub, 30, 498, 23, TerminalScreen.Dim); s.Text("> VISITORS PRESENT .... " + (1 + Root.Online.Room.Players.Values.Count(p => p.Place == Root.Place)), 30, 640, 21, TerminalScreen.Dim); s.Text("> VISITORS EXPECTED ... 0", 30, 662, 21, TerminalScreen.Dim); s.Fill(392, 48, 2, 638, TerminalScreen.Dark);
            s.Text("ENTRY " + (Array.IndexOf(list, e) + 1).ToString("00") + " OF " + list.Length + "  /  " + w.Title, 418, 72, 23, TerminalScreen.Dim); s.Text(e.Label, 418, 116, 58, new Color("efe3cc"), 0, TerminalScreen.Serif); s.Text(e.Lines.Any(l => l.Contains("Solo") || l.Contains("Alone")) ? "SOLO OK" : "BEST WITH FRIENDS", 418, 162, 24, hue); if (e.Lines.Any(l => l.Contains("200"))) s.Text("WIN = 200 BAGABUCKS", 660, 162, 24, TerminalScreen.Gold);
            Card(s, e.Target, 418, 198, W - 448, 572, 27, hue); s.Fill(418, 584, W - 448, 1, TerminalScreen.Dark); var rec = Root.Data.Levels.First(l => l.Id == e.Target);
            if (rec.RecordName == null) s.Text("No records for this mode.", 418, 620, 23, TerminalScreen.Dim); else if (rec.Score) { var v = Root.Save["records"]?[e.Target]; s.Text("RECORD", 418, 606, 19, TerminalScreen.Dim); s.Text(v == null ? "Not played yet." : "Best: " + v, 418, 634, 25, v == null ? TerminalScreen.Dim : TerminalScreen.Gold); } else Best(s, e.Target, Difficulty.Normal, null, 418, 606);
            bool open = Playable(e.Target); s.Key("enter", open ? "PLAY >" : "COMING SOON", 830, 612, 292, 62, 38, TerminalScreen.Blood, open, open ? Enter : null); Foot(s);
        }
    }
}
