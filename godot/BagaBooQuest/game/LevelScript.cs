using Godot;

namespace BagaBoo.Game
{
    /// <summary>Zasady jednego miejsca. Powstaje razem z poziomem i znika z nim, więc nie zostawia stanu.</summary>
    public abstract partial class LevelScript : Node3D
    {
        protected static readonly Color Amber = new Color(1, .69f, .19f), Yellow = new Color(1, .82f, .38f), Green = new Color(.35f, 1, .45f), Red = new Color(1, .25f, .18f);
        protected GameRoot Root;
        public static LevelScript For(string id, LevelView view, GameRoot root)
        {
            LevelScript s = id switch { "maze" => new MazeLevel(), "lasttile" => new LastTileLevel(), "redlight" => new RedLightLevel(), "lava" => new LavaLevel(), "levels" or "games" => new HallLevel(), "staff" => new StaffLevel(), _ => BagaBoo.Core.Rules.Hunt.IsHunt(id) ? new HuntLevel() : null }; if (s == null) return null; s.Root = root; view.AddChild(s); s.Begin(view); return s;
        }
        /// <summary>Miejsce ma już swoje zasady, a nie samą scenę.</summary>
        public static bool Playable(string id) => id == "maze" || id == "lasttile" || id == "redlight" || id == "lava" || BagaBoo.Core.Rules.Hunt.IsHunt(id);
        /// <summary>Laser dłoni na ekranach poziomu, gdy nie ma otwartego panelu.</summary>
        public virtual bool Point(Vector3 from, Vector3 dir, bool click, out Vector3 at, out bool over) { at = default; over = false; return false; }
        public virtual void PointLost() { }
        /// <summary>Otwarty panel zasłania widok: poziom chowa własne napisy przed oczami.</summary>
        public virtual void Covered(bool on) { }
        /// <summary>Gracz zmienił język: ekrany trzeba narysować od nowa.</summary>
        public virtual void Reworded() { }
        /// <summary>Młotek admina: true, gdy trafił w coś z poziomu (manekin treningowy).</summary>
        public virtual bool Hammered(Vector3 head, BagaBoo.Core.Net.Tool tool) => false;
        protected abstract void Begin(LevelView view);
        public abstract void Step(float dt);
        float beat;
        /// <summary>Bicie serca i drżenie dłoni: im bliżej potwór, tym szybciej (fear 0..1).</summary>
        protected void Heart(float dt, float fear)
        {
            Root.Player.Body.Fear = Mathf.MoveToward(Root.Player.Body.Fear, fear, dt * 2); if (fear <= .05f) return; beat -= dt; if (beat > 0) return;
            beat = Mathf.Lerp(1.15f, .42f, fear); Root.Audio.Play("heart", Root.Player.HeadAt, .25f + fear * .75f); Root.Player.Buzz(2, fear * .35, 40);
        }
        /// <summary>Wiadomość poziomu z sieci: u gospodarza od gościa o tym numerze, u gościa zawsze od gospodarza (0). Dane są niezaufane.</summary>
        public virtual void Receive(Newtonsoft.Json.Linq.JObject data, int from) { }
        /// <summary>Gracz wszedł w drzwi o tym numerze i zaraz opuści poziom.</summary>
        public virtual void Door(int index) { }
        /// <summary>Wołane przy wyjściu z poziomu, zanim zniknie.</summary>
        public virtual void End() { }
    }
}
