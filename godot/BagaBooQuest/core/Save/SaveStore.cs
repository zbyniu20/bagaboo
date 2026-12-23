using System;
using System.IO;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Save
{
    /// <summary>Dostęp do plików zapisu; w testach podmieniany, żeby przerwać zapis w dowolnym miejscu.</summary>
    public interface ISaveFiles
    {
        string Read(string name);              // null = brak pliku
        void Write(string name, string text);  // z wymuszeniem zapisu na nośnik
        void Move(string from, string to);     // zastępuje cel
        void Delete(string name);
    }

    public sealed class DiskSaveFiles : ISaveFiles
    {
        readonly string dir;
        public DiskSaveFiles(string directory) { dir = directory; Directory.CreateDirectory(dir); }
        string At(string name) => Path.Combine(dir, name);
        public string Read(string name) => File.Exists(At(name)) ? File.ReadAllText(At(name), Encoding.UTF8) : null;
        public void Write(string name, string text)
        {
            var bytes = new UTF8Encoding(false).GetBytes(text);
            using (var f = new FileStream(At(name), FileMode.Create, FileAccess.Write, FileShare.None)) { f.Write(bytes, 0, bytes.Length); f.Flush(true); }
        }
        public void Move(string from, string to) { if (File.Exists(At(to))) File.Replace(At(from), At(to), null); else File.Move(At(from), At(to)); }
        public void Delete(string name) => File.Delete(At(name));
    }

    public enum LoadResult { New, Ok, RestoredBackup, Unreadable }

    /// <summary>
    /// Zapis gry: nowy plik powstaje obok, dopiero potem zastępuje główny, a poprzedni zostaje kopią.
    /// W każdej chwili co najmniej jeden z plików (główny, nowy, kopia) jest kompletny.
    /// </summary>
    public sealed class SaveStore
    {
        public const int Schema = 1;
        const string Main = "save.json", Next = "save.json.new", Backup = "save.json.bak", BeforeImport = "save.before-import.json";
        readonly ISaveFiles files;
        public SaveStore(ISaveFiles files) { this.files = files; }

        public LoadResult Load(out JObject data)
        {
            string main = files.Read(Main), next = files.Read(Next), backup = files.Read(Backup);
            JObject a = Open(main), b = Open(next);
            // Przerwany zapis zostawia kompletny nowy plik: jest świeższy od głównego
            if (b != null && (a == null || Sequence(b) > Sequence(a))) { data = (JObject)b["d"]; return LoadResult.Ok; }
            if (a != null) { data = (JObject)a["d"]; return LoadResult.Ok; }
            var c = Open(backup);
            if (c != null) { data = (JObject)c["d"]; return LoadResult.RestoredBackup; }
            data = null;
            return main == null && next == null && backup == null ? LoadResult.New : LoadResult.Unreadable;
        }
        /// <summary>Odkłada nieczytelny zapis (uszkodzony albo z nowszej wersji gry) na bok, żeby nowa gra go nie nadpisała.</summary>
        public void SetAside(string tag)
        {
            foreach (var name in new[] { Main, Next, Backup }) if (files.Read(name) != null) files.Move(name, name + "." + tag);
        }
        static long Sequence(JObject envelope) => (long)envelope["n"];

        public void Save(JObject data)
        {
            var main = Open(files.Read(Main)); var pending = Open(files.Read(Next)); var backup = Open(files.Read(Backup));
            long n = 1 + Math.Max(main == null ? 0 : Sequence(main), Math.Max(pending == null ? 0 : Sequence(pending), backup == null ? 0 : Sequence(backup)));
            // Niedokończony, ale poprawny zapis z poprzedniego uruchomienia najpierw staje się głównym
            if (pending != null && (main == null || Sequence(pending) > Sequence(main))) { if (main != null) files.Move(Main, Backup); files.Move(Next, Main); main = pending; }
            files.Write(Next, Wrap(data, n));
            if (main != null) files.Move(Main, Backup);   // uszkodzony główny plik nigdy nie nadpisuje dobrej kopii
            files.Move(Next, Main);
        }

        public void KeepBeforeImport(JObject data) => files.Write(BeforeImport, Wrap(data, 0));
        /// <summary>Przywraca stan sprzed ostatniego importu; false = nie ma do czego wracać.</summary>
        public bool UndoImport(out JObject data)
        {
            var e = Open(files.Read(BeforeImport)); data = e == null ? null : (JObject)e["d"];
            if (e == null) return false;
            Save(data); files.Delete(BeforeImport);
            return true;
        }

        static string Wrap(JObject data, long n)
        {
            string d = data.ToString(Formatting.None);
            return "{\"v\":" + Schema + ",\"n\":" + n + ",\"c\":\"" + WebSave.Checksum(d) + "\",\"d\":" + d + "}";
        }
        static JObject Open(string text)
        {
            if (string.IsNullOrEmpty(text)) return null;
            try
            {
                var o = WebSave.Parse(text) as JObject;
                if (o == null || !(o["d"] is JObject d) || o["v"]?.Type != JTokenType.Integer || (int)o["v"] < 1 || (int)o["v"] > Schema || o["n"]?.Type != JTokenType.Integer) return null;
                return (string)o["c"] == WebSave.Checksum(d.ToString(Formatting.None)) ? o : null;
            }
            catch (JsonException) { return null; }
        }
    }
}
