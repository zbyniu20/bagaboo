Shader "BagaBoo/Gorilla"
{
    Properties { _MaskTex ("Mask", 2D) = "white" {} _FurColor ("Fur", Color) = (0.19, 0.185, 0.2, 1) _SkinColor ("Skin", Color) = (0.77, 0.76, 0.74, 1) }
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Opaque" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #include "Baga.hlsl"
            TEXTURE2D(_MaskTex); SAMPLER(sampler_MaskTex); CBUFFER_START(UnityPerMaterial) half4 _FurColor, _SkinColor; CBUFFER_END
            struct A { float3 p : POSITION; float3 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 p : SV_POSITION; half4 c : COLOR; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half3 n : TEXCOORD2; UNITY_VERTEX_OUTPUT_STEREO };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o); o.w = TransformObjectToWorld(i.p); o.p = TransformWorldToHClip(o.w); o.n = TransformObjectToWorldNormal(i.n); o.c = i.c; o.uv = i.uv; return o;
            }
            half4 frag(V i) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i); float dist = distance(_WorldSpaceCameraPos, i.w); half3 n = normalize(i.n), v = normalize(_WorldSpaceCameraPos - i.w);
                half3 m = SAMPLE_TEXTURE2D(_MaskTex, sampler_MaskTex, i.uv).rgb, c = lerp(lerp(_FurColor.rgb, _SkinColor.rgb, m.r) * m.g, 0.008, m.b); half wrap = 0.62 + 0.38 * dot(n, normalize(half3(0.35, 0.8, -0.45))), rim = pow(1 - saturate(dot(n, v)), 3); half3 l = c * (_BagaAmbient.rgb * (wrap + 0.35 * rim) + BagaTorch(i.w, n)); return half4(BagaFinish(l * 1.25, dist), 1);
            }
            ENDHLSL
        }
    }
}
