// Poświata lamp: kwadrat zwrócony do oka, dodawany do obrazu. Mały i tani, jedna siatka na poziom.
Shader "BagaBoo/Halo"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Transparent" "Queue" = "Transparent" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            Blend One One ZWrite Off Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #include "Baga.hlsl"
            struct A { float3 p : POSITION; half4 c : COLOR; float3 u : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID }; struct V { float4 p : SV_POSITION; half3 c : COLOR; float2 u : TEXCOORD0; UNITY_VERTEX_OUTPUT_STEREO };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o); float3 w = TransformObjectToWorld(i.p), f = _WorldSpaceCameraPos - w; float l = max(length(f), 0.01); f /= l;
                float3 r = normalize(cross(float3(0, 1, 0.001), f)), up = cross(f, r); o.p = TransformWorldToHClip(w + (r * i.u.x + up * i.u.y) * i.u.z + f * min(0.25, l * 0.5)); o.c = i.c.rgb * exp(-l * _BagaFogDensity) * saturate(l - 0.4); o.u = i.u.xy; return o;
            }
            half4 frag(V i) : SV_Target { half k = saturate(1 - length(i.u)); return half4(i.c * (k * k * 0.45), 0); }
            ENDHLSL
        }
    }
}
