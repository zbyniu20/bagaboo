Shader "BagaBoo/VertexColor"
{
    Properties { _Glow ("Glow", Float) = 0 }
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
            CBUFFER_START(UnityPerMaterial) float _Glow; CBUFFER_END
            struct A { float3 p : POSITION; float3 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 p : SV_POSITION; half4 c : COLOR; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half3 n : TEXCOORD2; UNITY_VERTEX_OUTPUT_STEREO };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o); o.w = TransformObjectToWorld(i.p); o.p = TransformWorldToHClip(o.w); o.n = TransformObjectToWorldNormal(i.n); o.c = i.c; o.uv = i.uv; return o;
            }
            half4 frag(V i) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i); float dist = distance(_WorldSpaceCameraPos, i.w); half3 n = normalize(i.n), v = normalize(_WorldSpaceCameraPos - i.w);
                half3 c = i.c.rgb; half wrap = 0.62 + 0.38 * dot(n, normalize(half3(0.35, 0.8, -0.45))), hi = pow(saturate(dot(reflect(-v, n), normalize(half3(0.35, 0.8, -0.45)))), 40) * 0.7; return half4(BagaFinish(c * (_BagaAmbient.rgb * wrap + BagaTorch(i.w, n) + _Glow) + hi * _BagaAmbient.rgb, dist), 1);
            }
            ENDHLSL
        }
    }
}
