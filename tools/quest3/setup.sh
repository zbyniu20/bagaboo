#!/usr/bin/env bash
# Pobiera darmowe narzędzia do budowania gry na Questa (bez konta i bez licencji): Godot 4.8 z C#, szablony eksportu, bibliotekę OpenXR i WebRTC.
# Użycie: tools/quest3/setup.sh [katalog narzędzi, domyślnie ~/.bagaboo-quest3]. Wymaga: .NET SDK 10, Java 17, a z pakietów systemu: adb apksigner zipalign aapt unzip.
set -euo pipefail
T="${1:-$HOME/.bagaboo-quest3}"; HERE="$(cd "$(dirname "$0")" && pwd)"; PROJECT="$HERE/../../godot/BagaBooQuest"; mkdir -p "$T/dl"
get() { # plik adres suma
  [ -f "$T/dl/$1" ] || { curl -fL --retry 3 -o "$T/dl/$1.part" "$2"; mv "$T/dl/$1.part" "$T/dl/$1"; }
  echo "$3  $T/dl/$1" | "sha$((${#3} * 4))sum" -c --quiet
}
G=https://github.com/godotengine
get godot.zip "$G/godot/releases/download/4.8-stable/Godot_v4.8-stable_mono_linux_x86_64.zip" 1f1c74707951bb597000bdeaabf5b2ce3df30db558abb5c6a8acd626893bd2cce17b53bca544e1f5ef7431e24670195220e77c236cf4c6eb84e07b0dd337ca6c
get templates.tpz "$G/godot/releases/download/4.8-stable/Godot_v4.8-stable_mono_export_templates.tpz" 50110c0834c8a5bd183aba85842d6836798084f22f25874d8289f2a4605e2192b732aba35d9298deb46314765f36f8461526fa655f0660fc58495535b130992c
get webrtc.zip "$G/webrtc-native/releases/download/1.2.2-stable/godot-extension-webrtc_native.zip" 98e9446921740d995bd9ca1be48798dc3c2ceed51e044a25ce18b3cff11f56e5
get loader.aar "https://repo1.maven.org/maven2/org/khronos/openxr/openxr_loader_for_android/1.1.63/openxr_loader_for_android-1.1.63.aar" 622419d2f6741c3443a3beb4779af0764318edd01830de967f24c741ebcded73
[ -d "$T/godot" ] || { unzip -q "$T/dl/godot.zip" -d "$T/godot.new"; mv "$T/godot.new" "$T/godot"; }
TPL="$HOME/.local/share/godot/export_templates/4.8.stable.mono"; mkdir -p "$TPL"
for f in android_debug.apk android_release.apk version.txt; do [ -f "$TPL/$f" ] || unzip -qoj "$T/dl/templates.tpz" "templates/$f" -d "$TPL"; done
# WebRTC: tylko Quest (arm64) i Linux (testy na komputerze)
A="$PROJECT/addons/webrtc_native"; [ -d "$A" ] || { rm -rf "$T/webrtc"; unzip -q "$T/dl/webrtc.zip" -d "$T/webrtc"; mkdir -p "$PROJECT/addons"; cp -r "$T/webrtc/addons/webrtc_native" "$A.new"; find "$A.new/lib" -mindepth 1 -maxdepth 1 ! -name '*android*arm64*' ! -name '*linux*x86_64*' -exec rm -rf {} +; mv "$A.new" "$A"; }
# Godot sprawdza tylko, czy te katalogi istnieją; budujemy z gotowego szablonu, więc SDK Google (i jego umowa) nie jest potrzebne
mkdir -p "$T/sdk/platforms/android-36" "$T/sdk/cmdline-tools/latest" "$T/sdk/platform-tools" "$T/sdk/build-tools/36.1.0"
ln -sf "$(command -v adb)" "$T/sdk/platform-tools/adb"; for f in apksigner zipalign; do ln -sf "$(command -v $f)" "$T/sdk/build-tools/36.1.0/$f"; done
mkdir -p "$HOME/.config/godot"; CFG="$HOME/.config/godot/editor_settings-4.8.tres"
[ -f "$CFG" ] || printf '[gd_resource type="EditorSettings" format=3]\n\n[resource]\nexport/android/java_sdk_path = "%s"\nexport/android/android_sdk_path = "%s"\n' "$(dirname "$(dirname "$(readlink -f "$(command -v javac || command -v java)")")")" "$T/sdk" > "$CFG"
echo "Gotowe. Teraz: python3 tools/quest3/build-apk.py --tools $T"
