using System;
using System.Collections.Generic;
using UnityEngine;

namespace BagaBoo.Game
{
    /// <summary>Dźwięki liczone przy starcie (bez plików) i pula źródeł przestrzennych; ambient poziomu to cicha pętla o charakterze zależnym od motywu.</summary>
    public sealed class Sounds : MonoBehaviour
    {
        const int Rate = 24000; readonly Dictionary<string, AudioClip> clips = new Dictionary<string, AudioClip>(); readonly AudioSource[] pool = new AudioSource[14]; int next; AudioSource ambient; public float Volume = 1;
        public static Sounds Create()
        {
            var s = new GameObject("Sounds").AddComponent<Sounds>(); DontDestroyOnLoad(s.gameObject);
            for (int i = 0; i < s.pool.Length; i++) { var o = new GameObject("voice"); o.transform.SetParent(s.transform); var a = o.AddComponent<AudioSource>(); a.playOnAwake = false; a.spatialBlend = 1; a.rolloffMode = AudioRolloffMode.Logarithmic; a.minDistance = .6f; a.maxDistance = 30; a.dopplerLevel = 0; s.pool[i] = a; }
            s.ambient = s.gameObject.AddComponent<AudioSource>(); s.ambient.loop = true; s.ambient.spatialBlend = 0;
            var rng = new System.Random(5); float N() => (float)(rng.NextDouble() * 2 - 1); float lp = 0; float Low(float x, float k) => lp += (x - lp) * k;
            s.Make("stone", .16f, t => Low(N(), .28f) * Mathf.Exp(-t * 42) * 1.6f); s.Make("wood", .2f, t => (Low(N(), .2f) * .5f + Mathf.Sin(t * 6.283f * 170) * .6f) * Mathf.Exp(-t * 30)); s.Make("metal", .5f, t => (Mathf.Sin(t * 6.283f * 612) * .35f + Mathf.Sin(t * 6.283f * 1377) * .22f + N() * .2f * Mathf.Exp(-t * 90)) * Mathf.Exp(-t * 11));
            s.Make("soft", .15f, t => Low(N(), .1f) * Mathf.Exp(-t * 34) * 2f); s.Make("boing", .55f, t => Mathf.Sin(6.283f * (120 * t + 160 * t * t)) * Mathf.Exp(-t * 6) * .7f); s.Make("click", .05f, t => Mathf.Sin(t * 6.283f * 900) * Mathf.Exp(-t * 90) * .6f); s.Make("back", .09f, t => Mathf.Sin(t * 6.283f * 480) * Mathf.Exp(-t * 50) * .6f);
            s.Make("coin", .35f, t => Mathf.Sin(t * 6.283f * (t < .07f ? 988 : 1319)) * Mathf.Exp(-t * 9) * .45f); s.Make("door", .9f, t => (Low(N(), .05f) * 1.8f + Mathf.Sin(t * 6.283f * (70 + 24 * Mathf.Sin(t * 19))) * .35f) * Mathf.Sin(Mathf.Clamp01(t / .9f) * Mathf.PI));
            float a1 = 0, a2 = 0; s.Make("heart", .34f, t => (Mathf.Sin(t * 6.283f * 52) * Mathf.Exp(-t * 26) + (t > .15f ? Mathf.Sin((t - .15f) * 6.283f * 46) * Mathf.Exp(-(t - .15f) * 28) * .7f : 0)) * 1.3f); s.Make("creak", 1.1f, t => { a1 += (95 + 60 * Mathf.Sin(t * 5.1f) + 22 * Mathf.Sin(t * 47)) / Rate; float w = a1 - Mathf.Floor(a1); return ((w * 2 - 1) * .35f + Low(N(), .12f) * .5f) * Mathf.Sin(Mathf.Clamp01(t / 1.1f) * Mathf.PI); });
            s.Make("scream", 1.25f, t => { a2 += (520 + 420 * Mathf.Exp(-t * 2.2f) + 70 * Mathf.Sin(t * 61) + 40 * Mathf.Sin(t * 143)) / Rate; float w = a2 - Mathf.Floor(a2); return Mathf.Clamp(((w * 2 - 1) * .55f + Mathf.Sin(a2 * 3.02f * 6.283f) * .3f + N() * .32f) * Mathf.Min(1, t * 30) * Mathf.Exp(-Mathf.Max(0, t - .5f) * 4), -1, 1) * .85f; }); s.Make("whisper", 1.6f, t => (N() - Low(N(), .5f)) * (.35f + .65f * Mathf.Abs(Mathf.Sin(t * 9.7f) * Mathf.Sin(t * 4.3f))) * Mathf.Sin(Mathf.Clamp01(t / 1.6f) * Mathf.PI) * .4f);
            s.Make("win", 1.1f, t => { float[] f = { 523, 659, 784, 1047 }; int i = Mathf.Min(3, (int)(t / .14f)); return Mathf.Sin(t * 6.283f * f[i]) * Mathf.Exp(-(t - i * .14f) * 4) * .4f; }); return s;
        }
        void Make(string name, float seconds, Func<float, float> f) { var d = new float[(int)(Rate * seconds)]; for (int i = 0; i < d.Length; i++) d[i] = Mathf.Clamp(f(i / (float)Rate) * Mathf.Min(1, (d.Length - i) / 200f), -1, 1); var c = AudioClip.Create(name, d.Length, 1, Rate, false); c.SetData(d, 0); clips[name] = c; }
        public void Play(string name, Vector3 at, float volume = 1, float pitch = 1) { if (!clips.TryGetValue(name, out var c)) return; var a = pool[next = (next + 1) % pool.Length]; a.transform.position = at; a.clip = c; a.volume = volume * Volume; a.pitch = pitch; a.Play(); }
        public void Tap(string material, float speed, Vector3 at) { string c = material == "metal" ? "metal" : material == "wood" ? "wood" : material == "soft" || material == "grass" || material == "snow" || material == "sand" ? "soft" : "stone"; Play(c, at, Mathf.Clamp(speed * .16f, .08f, .8f), UnityEngine.Random.Range(.88f, 1.12f)); }
        public void Ambient(string theme)
        {
            int n = Rate * 6; var d = new float[n]; var rng = new System.Random(theme.GetHashCode()); bool calm = theme == "calm" || theme == "game" || theme == "party"; float b = 0, root = calm ? 110 : 55 - Math.Abs(theme.GetHashCode() % 12);
            for (int i = 0; i < n; i++) { float t = i / (float)Rate; b += ((float)(rng.NextDouble() * 2 - 1) - b) * .012f; float W(float hz) => Mathf.Sin(6.2831853f * Mathf.Round(hz * 6) / 6 * t); float sw = .5f + .5f * Mathf.Sin(6.2831853f * t / 6); d[i] = b * 1.1f + (W(root) * .10f + W(root * (calm ? 1.5f : 1.414f)) * .06f * sw + W(root * 2) * .03f * (1 - sw)); }
            for (int i = 0; i < 2400; i++) { float k = i / 2400f; d[i] = d[i] * k + d[n - 2400 + i] * (1 - k); }   // miękki szew pętli
            if (ambient.clip != null) Destroy(ambient.clip); var c = AudioClip.Create("ambient", n - 2400, 1, Rate, false); Array.Resize(ref d, n - 2400); c.SetData(d, 0); ambient.clip = c; ambient.volume = .35f * Volume; ambient.Play();
        }
    }
}
