using System;
using System.Collections.Generic;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Dźwięki liczone przy starcie (bez plików) i pula źródeł przestrzennych; ambient poziomu to cicha pętla o charakterze zależnym od motywu.</summary>
    public sealed partial class Sounds : Node
    {
        const int Rate = 24000; const float Tau = Mathf.Tau; readonly Dictionary<string, AudioStreamWav> clips = new Dictionary<string, AudioStreamWav>(); readonly AudioStreamPlayer3D[] pool = new AudioStreamPlayer3D[16]; int next; AudioStreamPlayer ambient; float low; readonly Random rng = new Random(5);
        float N() => (float)(rng.NextDouble() * 2 - 1); float Low(float x, float k) => low += (x - low) * k;
        static float Exp(float x) => Mathf.Exp(x); static float Sin(float x) => Mathf.Sin(x); static float Bell(float t, float len) => Sin(Mathf.Clamp(t / len, 0, 1) * Mathf.Pi);
        public override void _Ready()
        {
            for (int i = 0; i < pool.Length; i++) { pool[i] = new AudioStreamPlayer3D { UnitSize = 4, MaxDistance = 34, AttenuationModel = AudioStreamPlayer3D.AttenuationModelEnum.InverseDistance }; AddChild(pool[i]); } ambient = new AudioStreamPlayer { VolumeDb = Mathf.LinearToDb(.35f) }; AddChild(ambient);
            Make("stone", .16f, t => Low(N(), .28f) * Exp(-t * 42) * 1.6f); Make("wood", .2f, t => (Low(N(), .2f) * .5f + Sin(t * Tau * 170) * .6f) * Exp(-t * 30)); Make("metal", .5f, t => (Sin(t * Tau * 612) * .35f + Sin(t * Tau * 1377) * .22f + N() * .2f * Exp(-t * 90)) * Exp(-t * 11));
            Make("soft", .15f, t => Low(N(), .1f) * Exp(-t * 34) * 2f); Make("boing", .55f, t => Sin(Tau * (120 * t + 160 * t * t)) * Exp(-t * 6) * .7f); Make("click", .05f, t => Sin(t * Tau * 900) * Exp(-t * 90) * .6f); Make("coin", .35f, t => Sin(t * Tau * (t < .07f ? 988 : 1319)) * Exp(-t * 9) * .45f);
            Make("door", .9f, t => (Low(N(), .05f) * 1.8f + Sin(t * Tau * (70 + 24 * Sin(t * 19))) * .35f) * Bell(t, .9f)); Make("heart", .34f, t => (Sin(t * Tau * 52) * Exp(-t * 26) + (t > .15f ? Sin((t - .15f) * Tau * 46) * Exp(-(t - .15f) * 28) * .7f : 0)) * 1.3f);
            float a = 0; float Saw(float hz) { a += hz / Rate; return (a - Mathf.Floor(a)) * 2 - 1; }
            Make("creak", 1.1f, t => (Saw(95 + 60 * Sin(t * 5.1f) + 22 * Sin(t * 47)) * .35f + Low(N(), .12f) * .5f) * Bell(t, 1.1f));
            Make("scream", 1.25f, t => Mathf.Clamp((Saw(520 + 420 * Exp(-t * 2.2f) + 70 * Sin(t * 61) + 40 * Sin(t * 143)) * .55f + Sin(a * 3.02f * Tau) * .3f + N() * .32f) * Mathf.Min(1, t * 30) * Exp(-Mathf.Max(0, t - .5f) * 4), -1, 1) * .85f);
            Make("purr", 1.1f, t => Low(N(), .10f) * (.5f + .5f * Mathf.Sign(Sin(t * Tau * 25))) * Bell(t, 1.1f) * 1.5f); Make("growl", .7f, t => (Saw(58 + 22 * t) * .5f + Low(N(), .1f) * .8f) * Bell(t, .7f)); Make("screech", .8f, t => (Saw(900 - 420 * t + 90 * Sin(t * 70)) * .35f + N() * .22f) * Mathf.Min(1, t * 25) * Exp(-t * 4)); Make("chime", .6f, t => (Sin(t * Tau * 523) + Sin(t * Tau * 1569) * .3f) * Exp(-t * 7) * .3f); Make("bones", .4f, t => (N() - Low(N(), .3f)) * (.4f + .6f * Mathf.Abs(Sin(t * 60))) * Exp(-t * 11) * .8f);
            Make("beep", .18f, t => Sin(t * Tau * 660) * Bell(t, .18f) * .4f); Make("go", .5f, t => (Sin(t * Tau * 880) + Sin(t * Tau * 1320) * .5f) * Exp(-t * 5) * .35f); Make("alarm", .7f, t => Mathf.Sign(Sin(t * Tau * (210 + 40 * Sin(t * 34)))) * Bell(t, .7f) * .3f);
            Make("crash", .8f, t => Mathf.Clamp(Low(N(), .22f) * 2.4f * Exp(-t * 7) + Sin(t * Tau * 58) * Exp(-t * 9) * .7f, -1, 1)); Make("rumble", 2.6f, t => (Low(N(), .03f) * 5 + Sin(t * Tau * 38) * .3f) * Bell(t, 2.6f) * .8f); Make("burn", .8f, t => (N() - Low(N(), .4f)) * Exp(-t * 5) * .55f);
            Make("gooby", 1.3f, t => (Sin(t * Tau * (240 + 170 * Sin(t * 31))) * .5f + Low(N(), .4f) * .8f + Mathf.Sign(Sin(t * Tau * (95 + 30 * Sin(t * 17)))) * .25f) * Bell(t, 1.3f)); Make("creep", .5f, t => (Low(N(), .1f) + Sin(t * Tau * (70 + 25 * Sin(t * 13))) * .5f) * Bell(t, .5f) * .8f);
            Make("whisper", 1.6f, t => (N() - Low(N(), .5f)) * (.35f + .65f * Mathf.Abs(Sin(t * 9.7f) * Sin(t * 4.3f))) * Bell(t, 1.6f) * .4f); float[] f = { 523, 659, 784, 1047 }; Make("win", 1.1f, t => { int i = Mathf.Min(3, (int)(t / .14f)); return Sin(t * Tau * f[i]) * Exp(-(t - i * .14f) * 4) * .4f; });
        }
        static AudioStreamWav Wav(float[] d, bool loop)
        {
            var b = new byte[d.Length * 2]; for (int i = 0; i < d.Length; i++) { short s = (short)(Mathf.Clamp(d[i], -1, 1) * 32767); b[i * 2] = (byte)s; b[i * 2 + 1] = (byte)(s >> 8); } return new AudioStreamWav { Format = AudioStreamWav.FormatEnum.Format16Bits, MixRate = Rate, Data = b, LoopMode = loop ? AudioStreamWav.LoopModeEnum.Forward : AudioStreamWav.LoopModeEnum.Disabled, LoopEnd = d.Length };
        }
        void Make(string name, float seconds, Func<float, float> f) { var d = new float[(int)(Rate * seconds)]; for (int i = 0; i < d.Length; i++) d[i] = f(i / (float)Rate) * Mathf.Min(1, (d.Length - i) / 200f); clips[name] = Wav(d, false); }
        public void Play(string name, Vector3 at, float volume = 1, float pitch = 1) { if (!clips.TryGetValue(name, out var c)) return; var a = pool[next = (next + 1) % pool.Length]; a.GlobalPosition = at; a.Stream = c; a.VolumeDb = Mathf.LinearToDb(Mathf.Max(.0001f, volume)); a.PitchScale = pitch; a.Play(); }
        public void Tap(string material, float speed, Vector3 at) { string c = material is "metal" or "wood" ? material : material is "soft" or "grass" or "snow" or "sand" ? "soft" : "stone"; Play(c, at, Mathf.Clamp(speed * .16f, .08f, .8f), (float)GD.RandRange(.88, 1.12)); }
        public void Ambient(string theme)
        {
            int n = Rate * 6, hash = 0; foreach (char ch in theme) hash = hash * 31 + ch; var d = new float[n]; var r = new Random(hash); bool calm = theme == "calm" || theme == "game" || theme == "party"; float b = 0, root = calm ? 110 : 55 - Math.Abs(hash % 12);
            for (int i = 0; i < n; i++) { float t = i / (float)Rate, sw = .5f + .5f * Sin(Tau * t / 6); b += ((float)(r.NextDouble() * 2 - 1) - b) * .012f; float W(float hz) => Sin(Tau * Mathf.Round(hz * 6) / 6 * t); d[i] = b * 1.1f + W(root) * .10f + W(root * (calm ? 1.5f : 1.414f)) * .06f * sw + W(root * 2) * .03f * (1 - sw); }
            for (int i = 0; i < 2400; i++) { float k = i / 2400f; d[i] = d[i] * k + d[n - 2400 + i] * (1 - k); } Array.Resize(ref d, n - 2400); ambient.Stream = Wav(d, true); ambient.Play();   // miękki szew pętli
        }
    }
}
