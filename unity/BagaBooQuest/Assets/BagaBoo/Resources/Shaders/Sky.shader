// Niebo: gradient od koloru mgły przy horyzoncie, w ciemnych miejscach gwiazdy. Kopuła rysowana po bryłach, więc zasłonięte niebo nic nie kosztuje.
Shader "BagaBoo/Sky"
{
    Properties { _SkyColor ("Sky", Vector) = (0, 0, 0, 1) }
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+400" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            Cull Front ZWrite Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #include "Baga.hlsl"
            CBUFFER_START(UnityPerMaterial) float4 _SkyColor; CBUFFER_END
            struct A { float3 p : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID }; struct V { float4 p : SV_POSITION; float3 d : TEXCOORD0; UNITY_VERTEX_OUTPUT_STEREO };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o); o.d = i.p; o.p = TransformWorldToHClip(_WorldSpaceCameraPos + normalize(i.p) * 200); return o; }
            float h(float3 p) { p = frac(p * 0.3183 + 0.1); p *= 17; return frac(p.x * p.y * p.z * (p.x + p.y + p.z)); }
            half4 frag(V i) : SV_Target
            {
                float3 n = normalize(i.d); float y = max(n.y, 0), night = 1 - smoothstep(0.05, 0.25, max(_SkyColor.r, max(_SkyColor.g, _SkyColor.b)));
                float3 top = lerp(_SkyColor.rgb * 0.55, _SkyColor.rgb * 0.35 + float3(0.004, 0.008, 0.028), night), c = lerp(_BagaFogColor.rgb * 1.25 + 0.01, top, pow(y, 0.45));
                c += night * step(0.9965, h(floor(n * 90))) * smoothstep(0.45, 0, length(frac(n * 90) - 0.5)) * smoothstep(0.06, 0.3, y) * float3(0.8, 0.85, 1); return half4(c, 1);
            }
            ENDHLSL
        }
    }
}
