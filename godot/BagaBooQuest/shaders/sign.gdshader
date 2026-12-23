shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, fog_disabled, depth_draw_never;
#include "baga.gdshaderinc"
uniform sampler2D atlas : source_color, filter_linear_mipmap_anisotropic;
varying vec3 wpos;
void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 vp = (MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz; POSITION = PROJECTION_MATRIX * vec4(vp * (1.0 - min(0.02, 0.004 + 0.0006 * length(vp)) / max(length(vp), 0.1)), 1.0);   // tuż przed ścianą, bez migotania
}
void fragment() { vec4 t = texture(atlas, UV); ALBEDO = mix(baga_fog.rgb, t.rgb, exp(-distance(CAMERA_POSITION_WORLD, wpos) * baga_fog.a)); ALPHA = t.a; }
