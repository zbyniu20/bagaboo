using Godot;

namespace BagaBoo.Game
{
    /// <summary>Zasady jednego miejsca. Powstaje razem z poziomem i znika z nim, więc nie zostawia stanu.</summary>
    public abstract partial class LevelScript : Node3D
    {
        protected GameRoot Root;
        public static LevelScript For(string id, LevelView view, GameRoot root)
        {
            LevelScript s = id switch { "maze" => new MazeLevel(), _ => null }; if (s == null) return null; s.Root = root; view.AddChild(s); s.Begin(view); return s;
        }
        protected abstract void Begin(LevelView view);
        public abstract void Step(float dt);
        /// <summary>Wiadomość poziomu z sieci: u gospodarza od gościa o tym numerze, u gościa zawsze od gospodarza (0). Dane są niezaufane.</summary>
        public virtual void Receive(Newtonsoft.Json.Linq.JObject data, int from) { }
        /// <summary>Wołane przy wyjściu z poziomu, zanim zniknie.</summary>
        public virtual void End() { }
    }
}
