using System;
using System.Collections.Generic;
using Concentus;
using Concentus.Enums;
using Godot;

namespace BagaBoo.Game.Net
{
    /// <summary>Głos: mikrofon do ramek Opus po 20 ms, a każdy słyszany gracz ma własny dekoder i odtwarzacz. Nic nie jest nagrywane ani zapisywane. Mikrofon działa tylko w pokoju.</summary>
    public sealed partial class VoiceChat : Node
    {
        const int Rate = 48000, Frame = 960; const float Gate = .012f; const double Hang = .35;
        sealed class Ear { public IOpusDecoder Decoder; public AudioStreamPlayer3D Player; public AudioStreamGeneratorPlayback Out; public int Size; }
        public Action<byte[]> Send = _ => { }; public float Level { get; private set; } public bool MicOn = true; public bool HasMic { get; private set; } public int SentFrames { get; private set; } public int HeardFrames { get; private set; }
        readonly Dictionary<int, Ear> ears = new Dictionary<int, Ear>(); readonly float[] pcm = new float[Frame], heard = new float[Frame * 6]; readonly byte[] packet = new byte[400]; int filled; double open; AudioEffectCapture capture; AudioStreamPlayer mic; IOpusEncoder encoder; bool on; double asked;

        public void Start() { on = true; asked = 0; TryMic(); }
        void TryMic()
        {
            if (mic != null) return; if (OS.HasFeature("android") && !Allowed()) { if (asked == 0) OS.RequestPermission("android.permission.RECORD_AUDIO"); asked = 2; return; }
            if (capture == null) { int bus = AudioServer.BusCount; AudioServer.AddBus(bus); AudioServer.SetBusName(bus, "Mic"); AudioServer.SetBusMute(bus, true); capture = new AudioEffectCapture { BufferLength = .3f }; AudioServer.AddBusEffect(bus, capture); }
            encoder ??= Encoder(); mic = new AudioStreamPlayer { Stream = new AudioStreamMicrophone(), Bus = "Mic" }; AddChild(mic); mic.Play(); capture.ClearBuffer(); filled = 0; HasMic = true;
        }
        static bool Allowed() { foreach (var p in OS.GetGrantedPermissions()) if (p == "android.permission.RECORD_AUDIO") return true; return false; }
        static IOpusEncoder Encoder() { var e = OpusCodecFactory.CreateEncoder(Rate, 1, OpusApplication.OPUS_APPLICATION_VOIP); e.Bitrate = 24000; e.Complexity = 3; e.UseInbandFEC = false; return e; }
        public void Stop() { on = false; mic?.QueueFree(); mic = null; HasMic = false; Level = 0; foreach (var e in ears.Values) e.Player.QueueFree(); ears.Clear(); }
        /// <summary>Gracz może nie dać zgody na mikrofon: nadal słyszy innych, a zgodę sprawdzamy ponownie co 2 s.</summary>
        public void Step(float dt)
        {
            if (!on) return; if (mic == null) { asked -= dt; if (asked <= 0) { asked = 2; TryMic(); } return; } int n = capture.GetFramesAvailable(); if (n <= 0) return; float mix = AudioServer.GetMixRate();
            if (Mathf.IsEqualApprox(mix, Rate)) foreach (var v in capture.GetBuffer(n)) Push((v.X + v.Y) * .5f); else { var b = capture.GetBuffer(n); int m = (int)(n * (double)Rate / mix); for (int i = 0; i < m; i++) { float at = i * mix / Rate; int k = Math.Min(n - 1, (int)at), q = Math.Min(n - 1, k + 1); Push(Mathf.Lerp(b[k].X + b[k].Y, b[q].X + b[q].Y, at - k) * .5f); } }
        }
        /// <summary>Jedna próbka z mikrofonu (albo z testu); pełna ramka idzie do sieci tylko, gdy ktoś mówi.</summary>
        public void Push(float v)
        {
            pcm[filled++] = v; if (filled < Frame) return; filled = 0; float sum = 0; foreach (float x in pcm) sum += x * x; float loud = MicOn ? Mathf.Sqrt(sum / Frame) : 0; Level = Mathf.Lerp(Level, Mathf.Clamp((loud - .005f) * 7, 0, 1), .5f); double now = Time.GetTicksMsec() / 1000.0; if (loud > Gate) open = now + Hang; if (!MicOn || now > open) return;
            encoder ??= Encoder(); int size = encoder.Encode(pcm, Frame, packet, packet.Length); if (size <= 2) return; var d = new byte[size]; Buffer.BlockCopy(packet, 0, d, 0, size); SentFrames++; Send(d);
        }
        /// <summary>Głos dochodzi z ust gracza: ciszej z daleka, z właściwej strony. Kto jest w innym miejscu, słychać go cicho jak przez radio.</summary>
        public void Place(int slot, Vector3? mouth, Vector3 ear) { if (!ears.TryGetValue(slot, out var e)) return; e.Player.GlobalPosition = mouth ?? ear + Vector3.Up * .2f; e.Player.VolumeDb = mouth == null ? -9 : 0; }
        public void Forget(int slot) { if (ears.Remove(slot, out var e)) e.Player.QueueFree(); }
        /// <summary>W dużym pokoju głos zajmuje mniej łącza gospodarza.</summary>
        public void Crowd(int players) { if (encoder != null) encoder.Bitrate = players > 10 ? 16000 : 24000; }
        /// <summary>Ramka od innego gracza. Gdy bufor jest pusty, dokładamy 60 ms zapasu na nierówną sieć; gdy urósł ponad 240 ms, pomijamy ramkę, żeby głos się nie spóźniał.</summary>
        public void Hear(int slot, byte[] frame)
        {
            if (!on) return; if (!ears.TryGetValue(slot, out var e))
            {
                var g = new AudioStreamGenerator { MixRate = Rate, BufferLength = .4f }; e = new Ear { Decoder = OpusCodecFactory.CreateDecoder(Rate, 1), Player = new AudioStreamPlayer3D { Stream = g, UnitSize = 2.5f, MaxDb = 3, AttenuationFilterDb = -12, TopLevel = true } }; AddChild(e.Player); e.Player.Play(); e.Out = (AudioStreamGeneratorPlayback)e.Player.GetStreamPlayback(); e.Size = e.Out.GetFramesAvailable(); ears[slot] = e;
            }
            int n; try { n = e.Decoder.Decode(frame, heard, heard.Length); } catch (OpusException) { return; } if (n <= 0) return; HeardFrames++; int waiting = e.Size - e.Out.GetFramesAvailable(); if (waiting > Rate * .24) return;
            int lead = waiting < Frame / 2 ? Rate * 60 / 1000 : 0; var b = new Vector2[lead + n]; for (int i = 0; i < n; i++) b[lead + i] = new Vector2(heard[i], heard[i]); if (e.Out.CanPushBuffer(b.Length)) e.Out.PushBuffer(b);
        }
    }
}
