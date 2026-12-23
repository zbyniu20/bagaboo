using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Net
{
    /// <summary>Zaproszenie, na które odpowiada ten gracz. Door = gospodarz przeszedł przez drzwi i zaprasza wszystkich.</summary>
    public sealed class Invite { public int Id; public string From, Level; public JObject Data; public bool Door; }

    /// <summary>
    /// Zaproszenia do wspólnej gry. Każdy gracz może zaprosić każdego z pokoju tam, gdzie sam jest. Na odpowiedź jest 10 s; cisza = odmowa i wtedy można zaprosić znowu.
    /// Po 3 zaproszeniach bez zgody ten sam gracz nie dostanie od nas kolejnego; zgoda zeruje licznik. Limit liczy gospodarz, więc nie obejdzie go zmieniona gra gościa.
    /// Drzwi gospodarza mają osobny licznik z tą samą granicą: kto 3 razy nie poszedł, tego gospodarz może zaprosić już tylko osobiście.
    /// </summary>
    public sealed partial class Room
    {
        public const int InviteLimit = 3; public const double InviteTime = 10, InviteGrace = 2;
        sealed class Asked { public int Id, From; public string Pair; public double Until; public bool Door; }
        readonly Dictionary<int, Asked> asked = new Dictionary<int, Asked>(); readonly Dictionary<string, int> misses = new Dictionary<string, int>(); readonly HashSet<int> due = new HashSet<int>(); int lastAsk;   // tylko u gospodarza; kluczem asked i due jest zapraszany
        readonly Dictionary<int, double> pending = new Dictionary<int, double>(); readonly Dictionary<int, int> left = new Dictionary<int, int>(); int myInvite;   // u każdego: nasze zaproszenia bez odpowiedzi i ile ich zostało
        public Action<Invite> Called = _ => { };

        // ---------- zapraszający ----------
        public bool Waiting(int slot) => pending.TryGetValue(slot, out double until) && now() < until; public int InvitesLeft(int slot) => left.TryGetValue(slot, out int n) ? n : InviteLimit;
        public void Call(int slot, string level, JObject data)
        {
            if (Mode == Modes.Solo || Waiting(slot) || !Players.ContainsKey(slot)) return; pending[slot] = now() + InviteTime + InviteGrace * 2; if (Mode == Modes.Host) Ask(0, slot, level, data, false); else Send(host, new JObject { ["t"] = "call", ["s"] = slot, ["level"] = level, ["data"] = data }); Changed();
        }
        void Reply(int slot, string r, int n)
        {
            if (!Players.TryGetValue(slot, out var p)) return; left[slot] = Math.Max(0, Math.Min(InviteLimit, n)); if (r != "sent" && r != "wait") pending.Remove(slot); string again = n > 0 ? " Invites left: " + n + "." : " You cannot invite them again.";
            string text = r == "sent" ? "Invite sent to " + p.Name + "." : r == "yes" ? p.Name + " accepted your invite!" : r == "no" ? p.Name + " declined." + again : r == "late" ? p.Name + " did not answer." + again : r == "busy" ? p.Name + " is answering another invite. Try again in a moment." : r == "limit" ? "You already invited " + p.Name + " " + InviteLimit + " times." : r == "skip" ? p.Name + " cannot join this place now." : null; if (text != null) Toast(text); Changed();
        }

        // ---------- zapraszany ----------
        void Got(Invite i) { myInvite = i.Id; Called(i); }
        /// <summary>true = idę, false = nie, null = nie da się (już tam jestem albo nie mam tego miejsca) i to nie liczy się do limitu.</summary>
        public void Answer(Invite i, bool? yes, bool late = false)
        {
            if (Mode == Modes.Solo || i.Id != myInvite) return; myInvite = 0; string r = yes == true ? "yes" : yes == null ? "skip" : late ? "late" : "no"; if (Mode == Modes.Host) Settle(0, i.Id, r); else Send(host, new JObject { ["t"] = "answer", ["id"] = i.Id, ["r"] = r });
        }

        // ---------- gospodarz ----------
        /// <summary>Gospodarz poszedł na inny poziom: goście dostają zaproszenie, także ci, którzy dołączą później. Nowe drzwi zastępują poprzednie.</summary>
        public void Lead(string level, JObject data)
        {
            follow = (level, data ?? new JObject()); if (Mode != Modes.Host) return; foreach (int to in asked.Where(a => a.Value.Door).Select(a => a.Key).ToArray()) asked.Remove(to); due.UnionWith(Players.Keys);
        }
        string NameOf(int slot) => slot == 0 ? (string)MyLook()["name"] : Players[slot].Name;
        void Ask(int from, int to, string level, JObject data, bool door)
        {
            if (from == to || level == "" || level == "staff" || to != 0 && !Players.ContainsKey(to)) return; string pair = (door ? "" : Staff.Low(NameOf(from))) + "\n" + Staff.Low(NameOf(to)); int free = InviteLimit - (misses.TryGetValue(pair, out int used) ? used : 0);
            if (free <= 0) { if (!door) Tell(from, to, "limit", 0); return; } if (asked.TryGetValue(to, out var a)) { if (!door) Tell(from, to, a.From == from && !a.Door ? "wait" : "busy", free); return; }
            a = asked[to] = new Asked { Id = lastAsk = lastAsk % 900 + 1, From = from, Pair = pair, Until = now() + InviteTime + InviteGrace, Door = door }; var clean = new JObject(); if (data?["seed"] is JValue { Value: long seed } && seed > 0 && seed <= 1000000000) clean["seed"] = seed;
            bool muted = !door && (to == 0 ? Players[from].Muted : Players[to].Mutes.Contains(from)); if (!muted) { if (to == 0) Got(new Invite { Id = a.Id, From = NameOf(from), Level = level, Data = clean }); else Send(Players[to].Link, new JObject { ["t"] = "called", ["id"] = a.Id, ["s"] = from, ["door"] = door, ["level"] = level, ["data"] = clean }); }   // wyciszony nie zaczepia; dowie się tylko, że nie było odpowiedzi
            if (!door) Tell(from, to, "sent", free);
        }
        void Tell(int from, int to, string r, int n) { if (from == 0) Reply(to, r, n); else if (Players.TryGetValue(from, out var p)) Send(p.Link, new JObject { ["t"] = "reply", ["s"] = to, ["r"] = r, ["n"] = n }); }
        void Settle(int to, int id, string r)
        {
            if (!asked.TryGetValue(to, out var a) || a.Id != id) return; asked.Remove(to); misses.TryGetValue(a.Pair, out int used); if (r == "yes") { misses.Remove(a.Pair); due.Remove(to); used = 0; } else if (r != "skip") misses[a.Pair] = ++used; if (!a.Door) Tell(a.From, to, r, InviteLimit - used);
        }
        void TickInvites(double t)
        {
            foreach (var a in asked.Where(a => t > a.Value.Until).ToArray()) Settle(a.Key, a.Value.Id, "late"); if (due.Count == 0) return; if (follow == null) { due.Clear(); return; }
            foreach (int to in due.Where(s => !asked.ContainsKey(s)).ToArray()) { due.Remove(to); Ask(-1, to, follow.Value.level, follow.Value.data, true); }
        }
        /// <summary>Gracz wyszedł: jego zaproszenie zostało bez zgody, a pytanie do niego przepada.</summary>
        void ForgetInvites(int slot) { asked.Remove(slot); due.Remove(slot); pending.Remove(slot); left.Remove(slot); foreach (var a in asked.Where(a => a.Value.From == slot).ToArray()) Settle(a.Key, a.Value.Id, "late"); }
        void ResetInvites() { asked.Clear(); misses.Clear(); due.Clear(); pending.Clear(); left.Clear(); myInvite = 0; }
    }
}
