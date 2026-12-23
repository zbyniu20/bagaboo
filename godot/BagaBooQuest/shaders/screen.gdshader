// Ekran terminala: gotowy obraz z płótna, delikatne linie, winieta i odblask szkła. Bez migania.
shader_type spatial;
render_mode unshaded, shadows_disabled, fog_disabled;
#include "baga.gdshaderinc"
uniform sampler2D picture : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform float lines = 0.0;
varying float dist;
void vertex() { dist = length((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz); }
void fragment() {
	vec3 c = texture(picture, UV).rgb * 1.5; vec2 q = UV * 2.0 - 1.0;
	c *= 1.0 - 0.10 * lines * (0.5 + 0.5 * sin(UV.y * 720.0)) * clamp(2.4 - dist, 0.0, 1.0); c *= 1.0 - 0.30 * dot(q, q) * 0.5;
	c += vec3(1.0, 0.95, 0.9) * 0.012 * clamp(1.0 - UV.x * 1.3 - UV.y * 0.9, 0.0, 1.0); ALBEDO = mix(baga_fog.rgb, c, exp(-dist * baga_fog.a));
}
