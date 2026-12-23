#ifndef BAGA_INCLUDED
#define BAGA_INCLUDED
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
float4 _BagaFogColor; float _BagaFogDensity;
float4 _BagaTorchPos, _BagaTorchDir, _BagaTorchColor;   // latarka: pozycja i zasięg, kierunek i cos kąta, kolor i moc
float4 _BagaAmbient;                                     // światło otoczenia przy graczu (dla postaci)
half3 BagaToLinear(half3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
half3 BagaTorch(float3 w, half3 n)
{
    float3 d = _BagaTorchPos.xyz - w; float l = length(d); d /= max(l, 0.01); half c = dot(-d, _BagaTorchDir.xyz), spot = smoothstep(_BagaTorchDir.w, _BagaTorchDir.w + 0.16, c), f = saturate(1 - l / max(_BagaTorchPos.w, 0.01));
    return _BagaTorchColor.rgb * (saturate(dot(n, (half3)d)) * spot * f * f * _BagaTorchColor.a);
}
half3 BagaFinish(half3 c, float dist)   // mgła w liniowym świetle po mapowaniu tonów: bez dodatkowego przebiegu ekranowego
{
    c *= 1.15; c = saturate((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14)); return lerp(_BagaFogColor.rgb, c, exp(-dist * _BagaFogDensity));
}
#endif
