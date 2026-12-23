using System.Linq;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>Odblokowanie osiągnięcia z nagrodą (unlockAchievement z core/economy.js).</summary>
    public static class Achievements
    {
        /// <returns>Tekst powiadomienia albo null, gdy osiągnięcie jest już odblokowane lub nieznane.</returns>
        public static string Unlock(JObject save, GameData data, string id, long nowMs)
        {
            if (!(save["achievements"] is JObject have)) save["achievements"] = have = new JObject(); if (have[id] != null) return null;
            var a = data.Raw["achievements"].FirstOrDefault(x => (string)x["id"] == id); if (a == null) return null; have[id] = nowMs; string kind = (string)a["reward"][0];
            if (kind == "bones") LevelReward.Add(save, (double)a["reward"][1]);
            else { if (!(save["owned"] is JArray owned)) save["owned"] = owned = new JArray(); string key = kind + ":" + (string)a["reward"][1]; if (owned.All(v => (string)v != key)) owned.Add(key); }
            return "Achievement: " + (string)a["name"] + "! Unlocked " + (string)a["rewardName"];
        }
    }
}
