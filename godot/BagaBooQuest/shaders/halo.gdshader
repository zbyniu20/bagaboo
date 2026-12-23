// Poświata lamp: kwadrat zwrócony do oka, dodawany do obrazu. Jedna siatka na poziom.
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, shadows_disabled, fog_disabled, depth_draw_never;
#include "baga.gdshaderinc"
varying vec2 q;
void vertex() {
	vec3 c = (MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz; float l = max(length(c), 0.01); vec3 f = -c / l, r = normalize(cross((VIEW_MATRIX * vec4(0.0, 1.0, 0.001, 0.0)).xyz, f)), up = cross(f, r); q = CUSTOM0.xy;
	POSITION = PROJECTION_MATRIX * vec4(c + (r * q.x + up * q.y) * CUSTOM0.z + f * min(0.25, l * 0.5), 1.0); COLOR.rgb *= exp(-l * baga_fog.a) * clamp(l - 0.4, 0.0, 1.0);
}
void fragment() { float k = clamp(1.0 - length(q), 0.0, 1.0); ALBEDO = COLOR.rgb * (k * k * 0.45); }
