using System;
using System.IO;
using System.Linq;
using BagaBoo.Game;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEditor.XR.Management;
using UnityEditor.XR.Management.Metadata;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.XR.Management;
using UnityEngine.XR.OpenXR;

namespace BagaBoo.EditorTools
{
    /// <summary>
    /// Powtarzalna konfiguracja i budowanie z wiersza poleceń:
    /// Unity -batchmode -quit -projectPath unity/BagaBooQuest -buildTarget Android -executeMethod BagaBoo.EditorTools.BuildTool.Setup
    /// ... -executeMethod BagaBoo.EditorTools.BuildTool.Preview -out /ścieżka/BagaBoo-Quest3-Preview.apk
    /// Klucz podpisu: zmienne BAGABOO_KEYSTORE, BAGABOO_KEYSTORE_PASS_FILE i BAGABOO_KEY_ALIAS (plik z hasłem poza repozytorium).
    /// </summary>
    public static class BuildTool
    {
        const string Scene = "Assets/BagaBoo/Main.unity", Pipeline = "Assets/BagaBoo/Settings/Quest.asset", RendererPath = "Assets/BagaBoo/Settings/QuestRenderer.asset";

        [MenuItem("BagaBoo/Setup project")]
        public static void Setup()
        {
            Directory.CreateDirectory("Assets/BagaBoo/Settings");
            var rd = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(RendererPath); if (rd == null) { rd = ScriptableObject.CreateInstance<UniversalRendererData>(); AssetDatabase.CreateAsset(rd, RendererPath); }
            var urp = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(Pipeline); if (urp == null) { urp = UniversalRenderPipelineAsset.Create(rd); AssetDatabase.CreateAsset(urp, Pipeline); }
            urp.msaaSampleCount = 4; urp.supportsHDR = false; urp.renderScale = 1; urp.supportsCameraDepthTexture = false; urp.supportsCameraOpaqueTexture = false; urp.shadowDistance = 0; urp.useSRPBatcher = true; EditorUtility.SetDirty(urp);
            GraphicsSettings.defaultRenderPipeline = urp; for (int i = 0; i < QualitySettings.count; i++) { QualitySettings.SetQualityLevel(i, false); QualitySettings.renderPipeline = urp; QualitySettings.vSyncCount = 0; }
            var android = NamedBuildTarget.Android; PlayerSettings.companyName = "BagaBoo"; PlayerSettings.productName = "BagaBoo"; PlayerSettings.SetApplicationIdentifier(android, "com.bagaboo.quest"); PlayerSettings.bundleVersion = "0.1.0"; PlayerSettings.Android.bundleVersionCode = Math.Max(1, PlayerSettings.Android.bundleVersionCode);
            PlayerSettings.SetScriptingBackend(android, ScriptingImplementation.IL2CPP); PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64; PlayerSettings.colorSpace = ColorSpace.Linear; PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android, false); PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.Vulkan });
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel32; PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevelAuto; PlayerSettings.defaultInterfaceOrientation = UIOrientation.LandscapeLeft; PlayerSettings.stripEngineCode = true; PlayerSettings.SetManagedStrippingLevel(android, ManagedStrippingLevel.Low); PlayerSettings.gcIncremental = true; EditorUserBuildSettings.androidBuildSubtarget = MobileTextureSubtarget.ASTC;
            Xr(); var s = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single); new GameObject("Game").AddComponent<GameRoot>(); RenderSettings.ambientMode = AmbientMode.Flat; EditorSceneManager.SaveScene(s, Scene); EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(Scene, true) };
            AssetDatabase.SaveAssets(); Debug.Log("BagaBoo: projekt skonfigurowany");
        }
        static void Xr()
        {
            Directory.CreateDirectory("Assets/XR"); if (!EditorBuildSettings.TryGetConfigObject(XRGeneralSettings.k_SettingsKey, out XRGeneralSettingsPerBuildTarget per)) { per = ScriptableObject.CreateInstance<XRGeneralSettingsPerBuildTarget>(); AssetDatabase.CreateAsset(per, "Assets/XR/XRGeneralSettings.asset"); EditorBuildSettings.AddConfigObject(XRGeneralSettings.k_SettingsKey, per, true); }
            if (!per.HasSettingsForBuildTarget(BuildTargetGroup.Android)) per.CreateDefaultSettingsForBuildTarget(BuildTargetGroup.Android); if (!per.HasManagerSettingsForBuildTarget(BuildTargetGroup.Android)) per.CreateDefaultManagerSettingsForBuildTarget(BuildTargetGroup.Android);
            var g = per.SettingsForBuildTarget(BuildTargetGroup.Android); g.InitManagerOnStart = true; if (!XRPackageMetadataStore.AssignLoader(g.AssignedSettings, "UnityEngine.XR.OpenXR.OpenXRLoader", BuildTargetGroup.Android)) throw new BuildFailedException("Nie udało się włączyć OpenXR"); EditorUtility.SetDirty(g); EditorUtility.SetDirty(per);
            var ox = OpenXRSettings.GetSettingsForBuildTargetGroup(BuildTargetGroup.Android); if (ox == null) throw new BuildFailedException("Brak ustawień OpenXR dla Androida"); ox.renderMode = OpenXRSettings.RenderMode.SinglePassInstanced; ox.depthSubmissionMode = OpenXRSettings.DepthSubmissionMode.None;
            string[] want = { "MetaQuestFeature", "MetaQuestTouchPlusControllerProfile", "OculusTouchControllerProfile" }; foreach (var f in ox.GetFeatures()) if (want.Contains(f.GetType().Name)) { f.enabled = true; EditorUtility.SetDirty(f); }
            var on = ox.GetFeatures().Where(f => f.enabled).Select(f => f.GetType().Name).ToArray(); foreach (var w in want) if (!on.Contains(w)) throw new BuildFailedException("Brak funkcji OpenXR: " + w); EditorUtility.SetDirty(ox);
        }
        public static void Preview() => Build();
        static void Build()
        {
            var args = Environment.GetCommandLineArgs(); string path = args[Array.IndexOf(args, "-out") + 1]; if (Array.IndexOf(args, "-out") < 0) throw new BuildFailedException("Podaj -out ścieżka.apk"); Directory.CreateDirectory(Path.GetDirectoryName(path)); if (File.Exists(path)) File.Delete(path);
            string ks = Environment.GetEnvironmentVariable("BAGABOO_KEYSTORE"); PlayerSettings.Android.useCustomKeystore = !string.IsNullOrEmpty(ks); if (PlayerSettings.Android.useCustomKeystore) { string pass = File.ReadAllText(Environment.GetEnvironmentVariable("BAGABOO_KEYSTORE_PASS_FILE")).Trim(); PlayerSettings.Android.keystoreName = ks; PlayerSettings.Android.keystorePass = pass; PlayerSettings.Android.keyaliasName = Environment.GetEnvironmentVariable("BAGABOO_KEY_ALIAS"); PlayerSettings.Android.keyaliasPass = pass; }
            var r = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = new[] { Scene }, target = BuildTarget.Android, locationPathName = path, options = BuildOptions.CompressWithLz4HC }); Debug.Log($"BagaBoo build: {r.summary.result}, błędy {r.summary.totalErrors}, ostrzeżenia {r.summary.totalWarnings}, rozmiar {r.summary.totalSize}, czas {r.summary.totalTime}");
            if (r.summary.result != BuildResult.Succeeded || !File.Exists(path)) throw new BuildFailedException("Budowanie nie powiodło się");
        }
    }

    /// <summary>Stałe reguły importu: goryl, tablica faktur, atlasy napisów. Ustawienia nie zależą od ręcznych kliknięć w edytorze.</summary>
    public sealed class ImportRules : AssetPostprocessor
    {
        void OnPreprocessModel()
        {
            if (!assetPath.StartsWith("Assets/BagaBoo/")) return; var m = (ModelImporter)assetImporter; m.bakeAxisConversion = true; m.importBlendShapes = true; m.importNormals = ModelImporterNormals.Import; m.importTangents = ModelImporterTangents.None; m.importBlendShapeNormals = ModelImporterNormals.None; m.animationType = ModelImporterAnimationType.Generic; m.importAnimation = !assetPath.Contains("Gorilla"); m.optimizeGameObjects = false; m.isReadable = false; m.maxBonesPerVertex = 4; m.meshCompression = ModelImporterMeshCompression.Off;
        }
        void OnPreprocessTexture()
        {
            if (!assetPath.StartsWith("Assets/BagaBoo/")) return; var t = (TextureImporter)assetImporter; t.mipmapEnabled = true; t.anisoLevel = 4;
            if (assetPath.EndsWith("Detail.png")) { t.sRGBTexture = false; t.textureShape = TextureImporterShape.Texture2DArray; var s = new TextureImporterSettings(); t.ReadTextureSettings(s); s.flipbookColumns = 1; s.flipbookRows = 8; t.SetTextureSettings(s); t.wrapMode = TextureWrapMode.Repeat; }
            else if (assetPath.EndsWith("_M.png")) { t.sRGBTexture = false; t.wrapMode = TextureWrapMode.Clamp; }
            else if (assetPath.EndsWith("_signs.png")) { t.alphaIsTransparency = true; t.wrapMode = TextureWrapMode.Clamp; t.maxTextureSize = 4096; t.mipMapBias = -.7f; }
            t.SetPlatformTextureSettings(new TextureImporterPlatformSettings { name = "Android", overridden = true, maxTextureSize = 4096, format = assetPath.EndsWith("_signs.png") ? TextureImporterFormat.ASTC_6x6 : TextureImporterFormat.ASTC_5x5 });
        }
    }
}
