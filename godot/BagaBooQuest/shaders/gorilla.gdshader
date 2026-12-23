shader_type spatial;
render_mode unshaded, shadows_disabled, fog_disabled;
#include "baga.gdshaderinc"
uniform sampler2D mask : filter_linear_mipmap;   // R = skóra, G = cieniowanie, B = czerń nozdrzy i ust
instance uniform vec4 fur : source_color, instance_index(2) = vec4(0.19, 0.185, 0.2, 1.0);
uniform vec3 skin = vec3(0.554, 0.538, 0.507);
varying vec3 wpos;
varying vec3 wn;
void vertex() { wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; wn = (MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz; }
void fragment() {
	vec3 n = normalize(wn), eye = CAMERA_POSITION_WORLD - wpos; float dist = length(eye); vec3 m = texture(mask, UV).rgb, c = mix(mix(fur.rgb, skin, m.r) * m.g, vec3(0.008), m.b);
	float wrap = 0.62 + 0.38 * dot(n, normalize(vec3(0.35, 0.8, 0.45))), rim = pow(1.0 - clamp(dot(n, eye / dist), 0.0, 1.0), 3.0);
	ALBEDO = finish(c * (baga_ambient.rgb * (wrap + 0.35 * rim) + torch(wpos, n) + underglow(wpos, n) * 0.3) * 1.25, dist);
}
