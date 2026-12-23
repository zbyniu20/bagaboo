using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using BagaBoo.Core.Net;
using Godot;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NetChannel = BagaBoo.Core.Net.Channel;

namespace BagaBoo.Game.Net
{
    /// <summary>
    /// Połączenia WebRTC między goglami. Serwer PeerJS tylko poznaje graczy ze sobą (kod pokoju na adres), dane gry płyną bezpośrednio.
    /// Bez serwera pośredniczącego (TURN) część sieci komórkowych, szkolnych i firmowych nie zestawi połączenia; można go wpisać w user://net.json.
    /// </summary>
    public sealed class PeerTransport : ITransport
    {
        const double ServerWait = 9, DirectWait = 15, Beat = 5, Retry = 5;
        public string MyId { get; private set; } = NewId();
        readonly string server; readonly Godot.Collections.Array ice = new Godot.Collections.Array(); readonly List<Link> links = new List<Link>();
        WebSocketPeer socket; bool online, hosting, everOnline; string target, token; double wait, beat, again; Action opened; Action<ILink> connected; Action<string> failed, stage;
        static double Now => Time.GetTicksMsec() / 1000.0;
        static string NewId() => "q3-" + Guid.NewGuid().ToString("N");

        /// <param name="serverOverride">Adres serwera sygnalizacyjnego do testów, np. ws://127.0.0.1:9000/peerjs</param>
        public PeerTransport(string serverOverride = null)
        {
            server = "wss://0.peerjs.com/peerjs"; foreach (string u in new[] { "stun:stun.l.google.com:19302", "stun:global.stun.twilio.com:3478" }) ice.Add(new Godot.Collections.Dictionary { ["urls"] = new Godot.Collections.Array { u } });
            if (FileAccess.FileExists("user://net.json")) try
                {
                    var o = JObject.Parse(FileAccess.GetFileAsString("user://net.json")); if (o["server"] is JValue { Value: string s } && (s.StartsWith("wss://") || s.StartsWith("ws://"))) server = s;
                    foreach (var e in o["ice"] as JArray ?? new JArray()) if ((string)e["url"] is string u && u.Length < 200 && (u.StartsWith("turn") || u.StartsWith("stun"))) ice.Add(new Godot.Collections.Dictionary { ["urls"] = new Godot.Collections.Array { u }, ["username"] = (string)e["user"] ?? "", ["credential"] = (string)e["password"] ?? "" });
                }
                catch (Exception e) when (e is JsonException || e is ArgumentException || e is InvalidCastException) { GD.PushWarning("net.json: " + e.Message); }
            if (serverOverride != null) { server = serverOverride; ice.Clear(); }
        }

        public void Host(string id, Action opened, Action<ILink> guest, Action<string> failed) { Close(); MyId = id; hosting = true; this.opened = opened; connected = guest; this.failed = failed; Connect(); }
        public void Join(string id, Action<string> stage, Action<ILink> opened, Action<string> failed) { Close(); MyId = NewId(); target = id; this.stage = stage; connected = opened; this.failed = failed; Connect(); }
        /// <summary>Zamknięte połączenia żyją jeszcze chwilę, żeby ostatnia wiadomość (np. pożegnanie) zdążyła wyjść.</summary>
        readonly List<(WebRtcPeerConnection pc, double at)> fading = new List<(WebRtcPeerConnection, double)>(); readonly List<(WebSocketPeer socket, double at)> hangingUp = new List<(WebSocketPeer, double)>();   // serwer zwalnia kod pokoju dopiero po domknięciu gniazda
        void HangUp() { if (socket == null) return; socket.Close(); hangingUp.Add((socket, Now + 2)); socket = null; }
        public void Close() { foreach (var l in links.ToArray()) l.Close(); links.Clear(); HangUp(); online = hosting = everOnline = false; target = null; opened = null; connected = null; failed = stage = null; wait = again = 0; }
        void Connect()
        {
            token ??= Guid.NewGuid().ToString("N").Substring(0, 12); online = false; wait = Now + ServerWait; socket = new WebSocketPeer { InboundBufferSize = 1 << 18, OutboundBufferSize = 1 << 18 };
            if (socket.ConnectToUrl($"{server}?key=peerjs&id={Uri.EscapeDataString(MyId)}&token={token}&version=1.5.4") != Error.Ok) wait = 0;
        }
        void Fail(string why) { var f = failed; if (hosting && everOnline && why == "server") { f?.Invoke(why); return; } Close(); f?.Invoke(why); }
        void Signal(string type, string dst, JObject payload) { if (online) socket.SendText(new JObject { ["type"] = type, ["dst"] = dst, ["payload"] = payload }.ToString(Formatting.None)); }

        /// <summary>Co klatkę, z wątku gry.</summary>
        public void Poll()
        {
            foreach (var l in links.ToArray()) l.Poll(); links.RemoveAll(l => l.Dead); double t = Now; for (int i = fading.Count - 1; i >= 0; i--) { fading[i].pc.Poll(); if (t > fading[i].at) { fading[i].pc.Close(); fading.RemoveAt(i); } }
            for (int i = hangingUp.Count - 1; i >= 0; i--) { hangingUp[i].socket.Poll(); if (t > hangingUp[i].at || hangingUp[i].socket.GetReadyState() == WebSocketPeer.State.Closed) hangingUp.RemoveAt(i); }
            if (again > 0 && t > again) { again = 0; Connect(); }   // gospodarz wraca na serwer po zerwaniu, żeby pokój znów przyjmował graczy
            if (socket == null) return; socket.Poll(); var state = socket.GetReadyState(); while (socket != null && state == WebSocketPeer.State.Open && socket.GetAvailablePacketCount() > 0) Message(Encoding.UTF8.GetString(socket.GetPacket())); if (socket == null) return;
            if (state == WebSocketPeer.State.Open) { if (online && t > beat) { beat = t + Beat; socket.SendText("{\"type\":\"HEARTBEAT\"}"); } if (!online && t > wait) Drop(); return; }
            if (state == WebSocketPeer.State.Closed || t > wait) Drop();
        }
        void Drop()
        {
            bool was = online; HangUp(); online = false; if (target != null && links.Any(l => l.Open)) return;   // gość po połączeniu nie potrzebuje już serwera
            if (hosting && everOnline) { again = Now + Retry; if (was) Fail("server"); return; } Fail("server");
        }
        void Message(string text)
        {
            JObject m; try { m = JObject.Parse(text); } catch (JsonException) { return; } string type = m["type"] as JValue is { Value: string q } ? q : "", src = m["src"] is JValue { Value: string w } ? w : ""; var p = m["payload"] as JObject;
            switch (type)
            {
                case "OPEN": online = true; beat = Now + Beat; if (hosting) { bool first = !everOnline; everOnline = true; if (first) opened?.Invoke(); } else if (target != null && links.Count == 0) { stage?.Invoke("host"); links.Add(new Link(this, target, true)); } break;
                case "ID-TAKEN": Fail("taken"); break;   // ten sam token wraca bez przeszkód, więc odmowa oznacza, że pokój ma już kto inny
                case "ERROR": case "INVALID-KEY": Fail("server"); break;
                case "EXPIRE": if (!hosting && src == target && links.Any(l => !l.Open)) Fail("nohost"); break;
                case "OFFER": if (hosting && p != null && src != "" && src.Length < 100 && links.Count < 24) { foreach (var o in links.Where(l => l.Id == src).ToArray()) o.Close(); var l = new Link(this, src, false); links.Add(l); l.Remote("offer", p); } break;
                case "ANSWER": if (p != null) links.FirstOrDefault(l => l.Id == src && l.Caller)?.Remote("answer", p); break;
                case "CANDIDATE": if (p != null) links.FirstOrDefault(l => l.Id == src)?.Candidate(p); break;
            }
        }

        sealed class Link : ILink
        {
            readonly PeerTransport net; readonly WebRtcPeerConnection pc = new WebRtcPeerConnection(); readonly WebRtcDataChannel[] channels = new WebRtcDataChannel[3]; readonly double deadline = Now + DirectWait; bool announced, described; readonly List<(string mid, long line, string text)> early = new List<(string, long, string)>(); double lost;
            public string Id { get; } public readonly bool Caller; public bool Dead { get; private set; } public bool Open => announced && !Dead; public Action<NetChannel, byte[]> Received { get; set; } public Action Closed { get; set; }
            public Link(PeerTransport net, string id, bool caller)
            {
                this.net = net; Id = id; Caller = caller; pc.Initialize(new Godot.Collections.Dictionary { ["iceServers"] = net.ice });
                pc.SessionDescriptionCreated += (type, sdp) => { if (Dead) return; pc.SetLocalDescription(type, sdp); net.Signal(type == "offer" ? "OFFER" : "ANSWER", id, new JObject { ["type"] = "data", ["connectionId"] = "dc_q3", ["sdp"] = new JObject { ["type"] = type, ["sdp"] = sdp } }); };
                pc.IceCandidateCreated += (mid, line, text) => { if (!Dead) net.Signal("CANDIDATE", id, new JObject { ["type"] = "data", ["connectionId"] = "dc_q3", ["candidate"] = new JObject { ["candidate"] = text, ["sdpMid"] = mid, ["sdpMLineIndex"] = line } }); };
                for (int i = 0; i < 3; i++) { var o = new Godot.Collections.Dictionary { ["negotiated"] = true, ["id"] = i + 1 }; if (i > 0) { o["ordered"] = false; o["maxRetransmits"] = 0; } channels[i] = pc.CreateDataChannel(((NetChannel)i).ToString(), o); if (channels[i] != null) channels[i].WriteMode = WebRtcDataChannel.WriteModeEnum.Binary; }
                if (channels.Any(c => c == null)) { GD.PushError("Brak WebRTC w tej kompilacji"); Dead = true; return; } if (caller) pc.CreateOffer();
            }
            public void Remote(string type, JObject p)
            {
                if (described || !(p["sdp"]?["sdp"] is JValue { Value: string sdp }) || sdp.Length > 20000) return; if (pc.SetRemoteDescription(type, sdp) != Error.Ok) return; described = true; foreach (var c in early) pc.AddIceCandidate(c.mid, (int)c.line, c.text); early.Clear();
            }
            public void Candidate(JObject p)
            {
                if (!(p["candidate"] is JObject c) || !(c["candidate"] is JValue { Value: string text }) || text.Length > 1000 || early.Count > 60) return; string mid = c["sdpMid"] is JValue { Value: string m } ? m : "0"; long line = c["sdpMLineIndex"] is JValue { Value: long n } && n >= 0 && n < 16 ? n : 0;
                if (described) pc.AddIceCandidate(mid, (int)line, text); else early.Add((mid, line, text));
            }
            public void Poll()
            {
                if (Dead) return; pc.Poll(); var s = pc.GetConnectionState(); if (!announced && channels.All(c => c.GetReadyState() == WebRtcDataChannel.ChannelState.Open)) { announced = true; net.connected?.Invoke(this); if (Dead) return; }
                for (int i = 0; i < 3; i++) for (int k = 0; k < 400 && !Dead && channels[i].GetAvailablePacketCount() > 0; k++) Received?.Invoke((NetChannel)i, channels[i].GetPacket()); if (Dead) return;
                if (!announced) { if (Now > deadline || s == WebRtcPeerConnection.ConnectionState.Failed || s == WebRtcPeerConnection.ConnectionState.Closed) { Dead = true; pc.Close(); if (Caller) net.Fail("direct"); } return; }
                lost = s == WebRtcPeerConnection.ConnectionState.Disconnected ? lost == 0 ? Now : lost : 0; if (s == WebRtcPeerConnection.ConnectionState.Failed || s == WebRtcPeerConnection.ConnectionState.Closed || channels[0].GetReadyState() >= WebRtcDataChannel.ChannelState.Closing || (lost > 0 && Now - lost > 8)) End();
            }
            void End() { if (Dead) return; Dead = true; pc.Close(); var c = Closed; Closed = null; c?.Invoke(); }
            public void Send(NetChannel c, byte[] d) { if (Open && (c == NetChannel.Events || channels[(int)c].GetBufferedAmount() < 65536)) channels[(int)c].PutPacket(d); }   // zatkane łącze: lepiej zgubić starą pozę niż ją opóźnić
            public void Close() { if (Dead) return; bool was = announced; Dead = true; Closed = null; Received = null; if (was) net.fading.Add((pc, Now + .4)); else pc.Close(); }
        }
    }
}
