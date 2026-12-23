using System.Collections.Generic;
using BagaBoo.Core.Rules;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Wybrany język gry. Domyślnie angielski, niezależnie od języka gogli.</summary>
    public static class Say
    {
        static readonly Dictionary<string, Lang> loaded = new Dictionary<string, Lang>(); static Lang now;
        static string Read(string id) => FileAccess.GetFileAsString("res://lang/" + id + ".txt");
        public static Lang Get(string id) { if (System.Array.IndexOf(Lang.Ids, id) < 0) id = Lang.Default; if (!loaded.TryGetValue(id, out var l)) loaded[id] = l = new Lang(id, Read(Lang.Default), Read(id)); return l; }
        public static Lang Now => now ??= Get(Lang.Default);
        public static void Use(string id) => now = Get(id);
        public static string T(string s) => Now.T(s);
    }
}
