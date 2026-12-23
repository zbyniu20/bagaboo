// Pojedyncza poświata zwrócona do oka. pair > 0: dwa punkty obok siebie (oczy w ciemności).
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, shadows_disabled, fog_disabled, depth_draw_never;
#include "baga.gdshaderinc"
instance uniform vec4 color = vec4(1.0);
instance uniform float radius = 0.5;
instance uniform float pair = 0.0;
varying vec2 q;
void vertex() {
	vec3 c = (MODELVIEW_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float l = max(length(c), 0.01); vec3 f = -c / l, r = normalize(cross((VIEW_MATRIX * vec4(0.0, 1.0, 0.001, 0.0)).xyz, f)), up = cross(f, r); q = VERTEX.xy * 2.0;
	POSITION = PROJECTION_MATRIX * vec4(c + (r * q.x + up * q.y) * radius + f * min(0.06, l * 0.3), 1.0); COLOR.rgb = color.rgb * (color.a * exp(-l * baga_fog.a * 0.6) * clamp(l * 2.0 - 0.6, 0.0, 1.0));
}
void fragment() { float d = pair > 0.0 ? length(vec2(abs(q.x) - 0.55, q.y)) * 2.4 : length(q), k = clamp(1.0 - d, 0.0, 1.0); ALBEDO = COLOR.rgb * (k * k); }
