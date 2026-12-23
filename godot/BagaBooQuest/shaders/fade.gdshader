shader_type spatial;
render_mode unshaded, blend_mix, cull_disabled, shadows_disabled, fog_disabled, depth_draw_never, depth_test_disabled;
uniform float amount = 1.0;
void vertex() { POSITION = vec4(VERTEX.xy, 1.0, 1.0); }
void fragment() { ALBEDO = vec3(0.0); ALPHA = amount; }
