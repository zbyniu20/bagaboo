// Świat: wypalone światło w wierzchołkach, faktury materiałów z tablicy tekstur, połysk bez świateł czasu rzeczywistego, latarka czołowa gracza.
Shader "BagaBoo/World"
{
    Properties { _Detail ("Detail", 2DArray) = "" {} }
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Opaque" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma target 4.5
            #include "Baga.hlsl"
            TEXTURE2D_ARRAY(_Detail); SAMPLER(sampler_Detail);
            struct A { float3 p : POSITION; half4 c : COLOR; half4 l : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 p : SV_POSITION; half4 c : COLOR; half3 l : TEXCOORD0; float3 w : TEXCOORD1; nointerpolation half m : TEXCOORD2; UNITY_VERTEX_OUTPUT_STEREO };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
                o.w = TransformObjectToWorld(i.p); o.p = TransformWorldToHClip(o.w); o.c = half4(BagaToLinear(i.c.rgb), i.c.a); o.l = i.l.rgb * i.l.rgb * 4; o.m = i.l.a * 255; return o;
            }
            half4 frag(V i) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);
                float3 toEye = _WorldSpaceCameraPos - i.w; float dist = length(toEye); half3 v = toEye / dist, n = normalize(cross(ddy(i.w), ddx(i.w))); n = dot(n, v) < 0 ? -n : n;
                half m = floor(i.m + 0.5), wet = step(127.5, m); m -= wet * 128; half3 an = abs(n), t, b; float2 uv;
                if (an.y > 0.6) { uv = i.w.xz; t = half3(1, 0, 0); b = half3(0, 0, 1); } else if (an.x > an.z) { uv = i.w.zy; t = half3(0, 0, 1); b = half3(0, 1, 0); } else { uv = i.w.xy; t = half3(1, 0, 0); b = half3(0, 1, 0); }
                half4 d = SAMPLE_TEXTURE2D_ARRAY(_Detail, sampler_Detail, uv * 0.5, m); half solid = 1 - i.c.a, near = saturate((26 - dist) / 18) * solid;
                half3 col = i.c.rgb * lerp(1, 0.35 + d.b * 1.4, (0.25 + 0.75 * near) * solid), nn = normalize(n + (t * (d.r * 2 - 1) + b * (d.g * 2 - 1)) * 0.5 * near), key = normalize(n + half3(0.35, 0.6, -0.25));
                half shape = clamp(dot(nn, key) / max(0.2, dot(n, key)), 0.4, 1.7), gloss = d.a * (wet > 0.5 ? 1 : 0.55), fr = pow(1 - saturate(dot(nn, v)), 4);
                half3 spec = i.l * gloss * (fr * 0.55 + (wet > 0.5 ? 0.10 : 0.02) * pow(saturate(reflect(-v, nn).y), 8)), lit = col * lerp(i.l * shape, 1.35, i.c.a) + spec * solid;
                lit += (col + gloss * 0.04) * BagaTorch(i.w, nn) * solid;
                return half4(BagaFinish(lit, dist), 1);
            }
            ENDHLSL
        }
    }
}
