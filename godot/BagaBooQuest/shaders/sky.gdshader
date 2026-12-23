// Niebo: gradient od koloru mgły przy horyzoncie, w ciemnych miejscach gwiazdy. Rysowane po bryłach, więc zasłonięte niebo nic nie kosztuje.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, fog_disabled, depth_draw_never;
#include "baga.gdshaderinc"
uniform vec4 sky = vec4(0.0);
varying vec3 dir;
void vertex() { dir = VERTEX; POSITION = PROJECTION_MATRIX * vec4(mat3(VIEW_MATRIX) * normalize(VERTEX) * 200.0, 1.0); }
float h(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void fragment() {
	vec3 n = normalize(dir); float y = max(n.y, 0.0), night = 1.0 - smoothstep(0.05, 0.25, max(sky.r, max(sky.g, sky.b)));
	vec3 top = mix(sky.rgb * 0.55, sky.rgb * 0.35 + vec3(0.004, 0.008, 0.028), night), c = mix(baga_fog.rgb * 1.25 + 0.01, top, pow(y, 0.45));
	c += night * step(0.9965, h(floor(n * 90.0))) * smoothstep(0.45, 0.0, length(fract(n * 90.0) - 0.5)) * smoothstep(0.06, 0.3, y) * vec3(0.8, 0.85, 1.0); ALBEDO = c;
}
