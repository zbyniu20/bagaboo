// Świat: wypalone światło w wierzchołkach (CUSTOM0), faktury materiałów z tablicy tekstur, połysk bez świateł czasu rzeczywistego, latarka gracza.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, fog_disabled;
#include "baga.gdshaderinc"
uniform sampler2DArray detail : repeat_enable, filter_linear_mipmap_anisotropic;
instance uniform vec4 tint : instance_index(0) = vec4(0.0);   // barwa części, którą steruje skrypt poziomu
global uniform float baga_light;   // mutator Pitch black
varying vec3 wpos;
varying vec3 baked;
varying flat float kind;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; COLOR.rgb = to_linear(COLOR.rgb); baked = CUSTOM0.rgb * CUSTOM0.rgb * (4.0 * baga_light); kind = CUSTOM0.a * 255.0;
}
void fragment() {
	vec3 eye = CAMERA_POSITION_WORLD - wpos; float dist = length(eye); vec3 v = eye / dist, n = normalize(cross(dFdx(wpos), dFdy(wpos))); n = dot(n, v) < 0.0 ? -n : n;
	float m = floor(kind + 0.5), wet = step(127.5, m); m -= wet * 128.0; vec3 an = abs(n), t, b; vec2 uv;
	if (an.y > 0.6) { uv = wpos.xz; t = vec3(1.0, 0.0, 0.0); b = vec3(0.0, 0.0, 1.0); } else if (an.x > an.z) { uv = wpos.zy; t = vec3(0.0, 0.0, 1.0); b = vec3(0.0, 1.0, 0.0); } else { uv = wpos.xy; t = vec3(1.0, 0.0, 0.0); b = vec3(0.0, 1.0, 0.0); }
	vec4 d = texture(detail, vec3(uv * 0.5, m)); float solid = 1.0 - COLOR.a, near = clamp((26.0 - dist) / 18.0, 0.0, 1.0) * solid;
	vec3 col = COLOR.rgb * mix(1.0, 0.35 + d.b * 1.4, (0.25 + 0.75 * near) * solid), nn = normalize(n + (t * (d.r * 2.0 - 1.0) + b * (d.g * 2.0 - 1.0)) * 0.5 * near), key = normalize(n + vec3(0.35, 0.6, 0.25));
	float shape = clamp(dot(nn, key) / max(0.2, dot(n, key)), 0.4, 1.7), gloss = d.a * mix(0.55, 1.0, wet), fr = pow(1.0 - clamp(dot(nn, v), 0.0, 1.0), 4.0);
	vec3 spec = baked * gloss * (fr * 0.55 + mix(0.02, 0.10, wet) * pow(clamp(reflect(-v, nn).y, 0.0, 1.0), 8.0)), lit = col * mix(baked * shape, vec3(1.35), COLOR.a) + spec * solid;
	lit += (col + gloss * 0.04) * (torch(wpos, nn) + underglow(wpos, nn)) * solid;
	lit = mix(lit, tint.rgb * 1.7, tint.a); ALBEDO = finish(lit, dist);
}
