// Płynąca lawa: dwie warstwy skorupy z jednej małej faktury, świecące pęknięcia, wolne pulsowanie. Bez świateł czasu rzeczywistego.
shader_type spatial;
render_mode unshaded, shadows_disabled, fog_disabled;
#include "baga.gdshaderinc"
uniform sampler2D noise : repeat_enable, filter_linear_mipmap;
varying vec3 wpos;
void vertex() { VERTEX.y += sin(TIME * 1.3 + VERTEX.x * 0.7) * cos(TIME * 0.9 + VERTEX.z * 0.5) * 0.04; wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	vec2 uv = wpos.xz * 0.09, flow = vec2(TIME * 0.006, TIME * 0.011); float w = texture(noise, uv * 0.5 - flow).r;
	float a = texture(noise, uv + flow + w * 0.07).r, b = texture(noise, uv * 2.7 - flow * 1.6 + w * 0.05).r, heat = clamp(1.0 - (a * 0.72 + b * 0.38), 0.0, 1.0);
	float crack = smoothstep(0.62, 0.97, heat + 0.05 * sin(TIME * 1.1 + w * 9.0)); vec3 crust = vec3(0.045, 0.010, 0.006) + vec3(0.34, 0.035, 0.0) * smoothstep(0.35, 0.75, heat), glow = mix(vec3(1.0, 0.10, 0.005), vec3(2.2, 0.85, 0.10), crack * crack);
	ALBEDO = finish(mix(crust, glow, crack), distance(CAMERA_POSITION_WORLD, wpos));
}
