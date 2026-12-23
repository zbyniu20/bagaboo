// Iskry nad lawą: ruch liczy karta graficzna z numeru cząstki, jedno wywołanie rysowania.
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, shadows_disabled, fog_disabled, depth_draw_never;
uniform vec3 area = vec3(19.0, 13.0, 64.0);
varying float fade;
varying vec2 q;
void vertex() {
	vec4 s = INSTANCE_CUSTOM; float t = fract(s.y + TIME * (0.03 + s.w * 0.04)); vec3 p = vec3((s.x - 0.5) * area.x + sin(TIME * (0.5 + s.w) + s.z * 40.0) * 0.5, t * area.y, (s.z - 0.5) * area.z);
	vec3 c = (MODELVIEW_MATRIX * vec4(p, 1.0)).xyz; q = VERTEX.xy * 2.0; POSITION = PROJECTION_MATRIX * vec4(c + vec3(VERTEX.xy, 0.0) * (0.05 + 0.06 * s.w), 1.0); fade = sin(t * 3.14159) * (0.6 + 0.4 * sin(TIME * 7.0 + s.x * 60.0)) * clamp(length(c) - 0.5, 0.0, 1.0);
}
void fragment() { float k = clamp(1.0 - length(q), 0.0, 1.0); ALBEDO = vec3(1.6, 0.55, 0.12) * k * fade; }
