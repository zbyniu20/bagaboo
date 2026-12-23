shader_type spatial;
render_mode unshaded, shadows_disabled, fog_disabled;
#include "baga.gdshaderinc"
instance uniform float glow : instance_index(0) = 0.0;   // numery nie mogą się pokrywać z gorilla.gdshader: głowa ma oba materiały
instance uniform vec4 tint : source_color, instance_index(1) = vec4(1.0);
varying vec3 wpos;
varying vec3 wn;
void vertex() { wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; wn = (MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz; }
void fragment() {
	vec3 n = normalize(wn), eye = CAMERA_POSITION_WORLD - wpos, key = normalize(vec3(0.35, 0.8, 0.45)); float dist = length(eye); vec3 v = eye / dist;
	float wrap = 0.62 + 0.38 * dot(n, key), hi = pow(clamp(dot(reflect(-v, n), key), 0.0, 1.0), 40.0) * 0.7;
	ALBEDO = finish(COLOR.rgb * tint.rgb * (baga_ambient.rgb * wrap + torch(wpos, n) + underglow(wpos, n) + glow) + hi * baga_ambient.rgb, dist);
}
