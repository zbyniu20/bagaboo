using System.Collections;
using System.Linq;
using BagaBoo.Core;
using BagaBoo.Core.Rules;
using BagaBoo.Core.Save;
using BagaBoo.Core.World;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace BagaBoo.Game
{
    /// <summary>Start gry i przejścia między miejscami. Wszystkie obiekty powstają tu, scena startowa ma tylko ten składnik.</summary>
    public sealed class GameRoot : MonoBehaviour
    {
        public static GameRoot Instance { get; private set; }
        public static IRigInput InputOverride;   // testy PlayMode i symulator podają własne próbki
        public PlayerRig Player { get; private set; }
        public LevelView Level { get; private set; }
        public GameData Data { get; private set; }
        public JObject Save { get; private set; }
        public string LevelId => Level != null ? Level.Layout.Id : null;
        public bool Busy { get; private set; }
        public Materials Mats => mats; public Sounds Audio => sounds; LevelScript script; float scareUntil; Doll scareDoll; readonly System.Collections.Generic.Queue<(string text, float seconds)> toasts = new System.Collections.Generic.Queue<(string, float)>();
        Materials mats; Sounds sounds; SaveStore store; DoorLock doors; Portal[] portals; Panel panel; LineRenderer[] lasers; TextMesh hint; float hintUntil, fade = 1; MeshRenderer fadeQuad; string previous, loadNote; bool[] wasTrigger = new bool[2]; float titleGuard;
        static readonly int ColorId = Shader.PropertyToID("_Color");

        void Awake()
        {
            Instance = this; Application.targetFrameRate = -1; Data = new GameData(Resources.Load<TextAsset>("game-data").text); store = new SaveStore(new DiskSaveFiles(Application.persistentDataPath)); var loaded = store.Load(out var data); Save = data ?? new JObject(); if (loaded == LoadResult.Unreadable) store.SetAside("unreadable-" + System.DateTime.UtcNow.ToString("yyyyMMddHHmmss"));
            loadNote = loaded == LoadResult.Unreadable ? "Your save could not be read. It was kept, and a new game started." : loaded == LoadResult.RestoredBackup ? "Your save was restored from the backup." : null;
            mats = new Materials(); sounds = Sounds.Create(); Player = PlayerRig.Create(mats, InputOverride ?? new XrInput(), sounds, Fur());
            lasers = new[] { Laser(), Laser() }; var f = new GameObject("fade"); f.transform.SetParent(Player.Eyes.transform, false); f.transform.localPosition = new Vector3(0, 0, .12f); f.transform.localScale = new Vector3(1, 1, 1); var m = new Mesh { vertices = new[] { new Vector3(-1, -1), new Vector3(1, -1), new Vector3(1, 1), new Vector3(-1, 1) }, uv = new Vector2[4], triangles = new[] { 0, 2, 1, 0, 3, 2 } }; f.AddComponent<MeshFilter>().sharedMesh = m; fadeQuad = f.AddComponent<MeshRenderer>(); fadeQuad.sharedMaterial = new Material(mats.Ui) { renderQueue = 4000 };
            var h = new GameObject("hint"); h.transform.SetParent(Player.Eyes.transform, false); h.transform.localPosition = new Vector3(0, -.32f, 1.4f); hint = h.AddComponent<TextMesh>(); hint.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); hint.GetComponent<MeshRenderer>().sharedMaterial = hint.font.material; hint.fontSize = 64; hint.characterSize = .009f; hint.anchor = TextAnchor.MiddleCenter; hint.alignment = TextAlignment.Center;
            StartCoroutine(Go("lobby", null, true));
        }
        Color Fur() { var c = (string)Save.SelectToken("game.look.color"); return ColorUtility.TryParseHtmlString(c ?? "", out var q) ? q : new Color(.19f, .185f, .20f); }
        LineRenderer Laser() { var l = new GameObject("laser").AddComponent<LineRenderer>(); l.sharedMaterial = mats.Ui; l.widthMultiplier = .004f; l.positionCount = 2; l.enabled = false; return l; }
        /// <summary>Komunikat przed oczami. Kolejne czekają na swoją kolej, ale kolejka jest krótka, żeby nie pokazywać starych wiadomości.</summary>
        public void Toast(string text, float seconds = 2.6f) { if (text == hint.text && Time.time < hintUntil + .1f) { hintUntil = Mathf.Max(hintUntil, Time.time + seconds); return; } if (toasts.Count > 0 && toasts.Last().text == text) return; if (toasts.Count >= 4) toasts.Dequeue(); toasts.Enqueue((text, seconds)); }
        void ShowToast() { if (Time.time >= hintUntil && toasts.Count > 0) { var t = toasts.Dequeue(); hint.text = t.text; hintUntil = Time.time + t.seconds; } hint.gameObject.SetActive(Time.time < hintUntil); }
        public void Travel(string id) => StartCoroutine(Go(id));
        public void Blink() => fade = 1;
        public void AddPortal(string target, Box box, Vec3d? spawn) { Level.Layout.Portals.Add(new LevelLayout.Portal { Target = target, Box = box, Spawn = spawn }); portals = Level.Layout.Portals.Select(p => new Portal(p.Target, p.Box)).ToArray(); }
        /// <summary>Nagroda za przejście i rekord czasu, z komunikatami jak w oryginale.</summary>
        public void Reward(string level, int first, int repeat, string label, double seconds)
        {
            var now = System.DateTime.Now; var df = Difficulty.For(Save, level); var r = LevelReward.Give(Save, level, first, repeat, now.Year + "-" + now.Month + "-" + now.Day, System.DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            Toast(r.LimitReached ? "Daily reward limit for this level reached. Come back tomorrow!" : $"+{r.Amount} Bones: {(r.First ? "first " : "")}{label}{(df == Difficulty.Normal ? "" : " [" + df.Name + "]")}"); if (r.NightmareBonus > 0) Toast($"+{r.NightmareBonus} Bones: first Nightmare clear!");
            if (df == Difficulty.Easy) Toast("Easy runs do not count for records"); else if (LevelReward.Record(Save, level, seconds)) { int s = (int)seconds; Toast($"New record: {s / 60}:{s % 60:00}"); }
        }
        public void Unlock(string id) { var t = Achievements.Unlock(Save, Data, id, System.DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()); if (t != null) Toast(t); }
        /// <summary>Twarz potwora tuż przed oczami i krzyk; bez błysków, żeby nie szkodzić osobom wrażliwym na światło.</summary>
        public void Scare() { sounds.Play("scream", Player.Eyes.transform.position, 1, 1.15f); Player.Buzz(2, 1, 350); scareUntil = Time.time + .75f; if (scareDoll == null) { scareDoll = Doll.Create("Mannequin", mats, transform); scareDoll.Eyes(true); scareDoll.Hunting = true; } }
        void ShowScare(float dt)
        {
            if (scareDoll == null) return; bool on = Time.time < scareUntil; scareDoll.gameObject.SetActive(on); if (!on) return; var e = Player.Eyes.transform; var f = e.forward; f.y = 0; f = f.sqrMagnitude < .01f ? Vector3.forward : f.normalized; float k = Mathf.Clamp01(1 - (scareUntil - Time.time) / .75f); var at = e.position + f * Mathf.Lerp(1.1f, .5f, Mathf.Min(1, k * 4)); at.y = e.position.y - 1.72f; scareDoll.Move(at, -f, dt);
        }

        public IEnumerator Go(string id, Vec3d? spawn = null, bool first = false)
        {
            if (Busy) yield break; Busy = true; Close(); if (!first) { sounds.Play("door", Player.Eyes.transform.position, .7f); for (; fade < 1; fade = Mathf.Min(1, fade + Time.unscaledDeltaTime * 4)) yield return null; }
            if (!LevelView.Exists(id)) { Toast("This place is not in the preview yet"); Busy = false; yield break; }
            if (Level != null) { previous = Level.Layout.Id; script = null; Destroy(Level.gameObject); Level = null; toasts.Clear(); yield return Resources.UnloadUnusedAssets(); }
            Level = LevelView.Load(id, mats, id == "maze" ? MazeLevel.Prepare : (System.Action<LevelLayout, LevelGeometry>)null); var info = Data.Levels.First(l => l.Id == id); var at = spawn ?? Level.Layout.Spawn; Player.Eyes.backgroundColor = Level.Background; Player.TorchOn = info.Kind == "level"; Player.Enter(Level.Layout.Motor, at, info.Kind == "level" ? new Color(.62f, .62f, .68f) : new Color(.95f, .92f, .90f));
            script = LevelScript.For(id, Level, this); portals = Level.Layout.Portals.Select(p => new Portal(p.Target, p.Box)).ToArray(); doors = new DoorLock(id, previous, at, portals); sounds.Ambient(info.Theme ?? "calm"); yield return null; Busy = false; Toast(info.Name, 1.8f);
            if (first) Title(); if (first && loadNote != null) Toast(loadNote, 6);
        }
        void Update()
        {
            float dt = Mathf.Min(Time.deltaTime, .1f); Player.Step(dt); fade = Mathf.MoveTowards(fade, Busy ? 1 : 0, dt * 3); fadeQuad.enabled = fade > .001f; fadeQuad.sharedMaterial.SetColor(ColorId, new Color(0, 0, 0, fade)); ShowToast(); ShowScare(dt);
            if (!Busy && Level != null && panel == null && script != null) script.Step(dt);   // panel zatrzymuje przebieg poziomu w grze solo
            Point(); if (Player.Sample.Left.MenuDown || Player.Sample.Left.SecondaryDown) { if (panel != null) Close(); else Pause(); }
            if (Player.Sample.Right.PrimaryDown) Player.TorchOn = !Player.TorchOn;
            if (!Busy && Level != null && panel == null && !Player.Frozen) CheckDoors();
        }
        void CheckDoors()
        {
            var me = Player.Motor.Position; double now = Time.timeAsDouble; doors.Tick(now, me, portals);
            for (int i = 0; i < portals.Length; i++) { var p = portals[i]; if (!p.Zone.Contains(me)) continue; if (doors.Blocks(p.Target, now)) { Toast(doors.Message(now), .4f); continue; } if (p.Target == "staff") { Toast("Staff only"); continue; } StartCoroutine(Go(p.Target, Level.Layout.Portals[i].Spawn)); return; }
        }
        void Point()
        {
            for (int i = 0; i < 2; i++)
            {
                bool down = Player.Sample.Hand(i).Trigger > .6f, click = down && !wasTrigger[i]; wasTrigger[i] = down; var ray = Player.Laser(i); Vector3 at = default; bool over = false, on = panel != null && panel.Point(ray, click && Time.time > titleGuard, out at, out over); if (on && click) sounds.Play("click", at, .6f);
                lasers[i].enabled = on; if (on) { lasers[i].SetPosition(0, ray.origin); lasers[i].SetPosition(1, at); lasers[i].startColor = lasers[i].endColor = over ? new Color(1, .5f, .1f) : new Color(1, 1, 1, .5f); }
            }
        }
        public void Close() { if (panel != null) Destroy(panel.gameObject); panel = null; }
        Panel Open(float w, float h) { Close(); titleGuard = Time.time + .25f; panel = Panel.Create(mats, w, h, new Color(.05f, .04f, .07f, .94f)); panel.PlaceBefore(Player.Eyes.transform, 1.5f); return panel; }
        public void Title()
        {
            var p = Open(1.25f, .95f); p.Text("BagaBoo", 0, .32f, .15f, new Color(1, .5f, .12f)); p.Text("Preview", 0, .21f, .035f, new Color(.7f, .66f, .74f));
            p.AddButton("Play solo as Guest", 0, .07f, .85f, .14f, () => { Persist(); Close(); }); p.AddButton("Choose a place", 0, -.10f, .85f, .14f, () => Places(0)); p.Text("Push off the ground with your hands to move.\nRight stick looks around. A = lamp, Y or Menu = this panel.", 0, -.32f, .032f, new Color(.8f, .78f, .84f));
        }
        void Pause()
        {
            var p = Open(1.0f, .85f); p.Text(Data.Levels.First(l => l.Id == LevelId).Name, 0, .32f, .06f, Color.white); p.AddButton("Continue", 0, .17f, .75f, .12f, Close); p.AddButton("Back to Lobby", 0, .02f, .75f, .12f, () => StartCoroutine(Go("lobby")), LevelId != "lobby"); p.AddButton("Choose a place", 0, -.13f, .75f, .12f, () => Places(0));
            p.AddButton(Player.Motor.SnapTurn ? "Turning: snap" : "Turning: smooth", 0, -.28f, .75f, .12f, () => { Player.Motor.SnapTurn = !Player.Motor.SnapTurn; Pause(); });
        }
        void Places(int page)
        {
            var all = Data.Playable.Where(l => !l.Hidden && l.Id != "staff").ToArray(); const int per = 12; var p = Open(1.5f, 1.1f); p.Text("Choose a place", 0, .46f, .06f, new Color(1, .5f, .12f));
            for (int i = 0; i < per && page * per + i < all.Length; i++) { var l = all[page * per + i]; p.AddButton(l.Name, -.47f + (i % 3) * .47f, .32f - i / 3 * .16f, .45f, .13f, () => StartCoroutine(Go(l.Id))); }
            p.AddButton("<", -.5f, -.44f, .2f, .12f, () => Places(page - 1), page > 0); p.AddButton("Close", 0, -.44f, .4f, .12f, Close); p.AddButton(">", .5f, -.44f, .2f, .12f, () => Places(page + 1), (page + 1) * per < all.Length);
        }
        public void Persist() { try { store.Save(Save); } catch (System.IO.IOException e) { Toast("Saving failed: " + e.GetType().Name); } }
        void OnApplicationPause(bool paused) { if (paused && Save != null) Persist(); }
    }
}
