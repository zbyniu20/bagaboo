using UnityEngine;

namespace BagaBoo.Game
{
    /// <summary>Zasady jednego miejsca. Powstaje razem z poziomem i znika z nim, więc nie zostawia stanu.</summary>
    public abstract class LevelScript : MonoBehaviour
    {
        protected GameRoot Root;
        public static LevelScript For(string id, LevelView view, GameRoot root)
        {
            LevelScript s = id == "maze" ? view.gameObject.AddComponent<MazeLevel>() : null; if (s != null) { s.Root = root; s.Begin(view); } return s;
        }
        protected abstract void Begin(LevelView view);
        public abstract void Step(float dt);
    }
}
