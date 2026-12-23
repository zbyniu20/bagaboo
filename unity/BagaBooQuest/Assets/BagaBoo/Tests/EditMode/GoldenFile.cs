using System.IO;
using System.Runtime.CompilerServices;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Tests
{
    /// <summary>Dane porównawcze wygenerowane z oryginalnych modułów JS (tools/quest3/golden).</summary>
    static class GoldenFile
    {
        public static string Assets => Directory.GetParent(Path.GetDirectoryName(Here())).Parent.FullName;
        static string Here([CallerFilePath] string here = "") => here;
        public static JToken Load(string name, [CallerFilePath] string here = "") =>
            JToken.Parse(File.ReadAllText(Path.Combine(Path.GetDirectoryName(here), "Golden", name)));
    }
}
