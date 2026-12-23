// Wspólne dla wszystkich shaderów: mgła, latarka czołowa i mapowanie tonów liczone w materiale, bez przebiegów ekranowych.
global uniform vec4 baga_fog;        // kolor liniowy, w = gęstość
global uniform vec4 baga_torch_pos;  // pozycja, w = zasięg
global uniform vec4 baga_torch_dir;  // kierunek, w = cosinus kąta stożka
global uniform vec4 baga_torch_color;
global uniform vec4 baga_ambient;    // światło otoczenia przy graczu (dla postaci)
global uniform vec4 baga_glow;       // łuna od świecącej podłogi (lawa): kolor, w = wysokość powierzchni

vec3 to_linear(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
global uniform vec4 baga_lamp_pos;    // ruchome światło potwora (latarnia, oczy): xyz, w = zasięg
global uniform vec4 baga_lamp_color;
vec3 lamp(vec3 p, vec3 n) { vec3 d = baga_lamp_pos.xyz - p; float l2 = dot(d, d), r = baga_lamp_pos.w, k = clamp(1.0 - l2 / (r * r), 0.0, 1.0); return baga_lamp_color.rgb * (k * k / (1.0 + l2 * 0.35) * (0.25 + 0.75 * clamp(dot(n, d) * inversesqrt(l2 + 0.0001), 0.0, 1.0))); }
vec3 torch(vec3 w, vec3 n) {
	vec3 d = baga_torch_pos.xyz - w; float l = length(d); d /= max(l, 0.01);
	float c = dot(-d, baga_torch_dir.xyz), spot = smoothstep(baga_torch_dir.w, baga_torch_dir.w + 0.16, c), f = clamp(1.0 - l / max(baga_torch_pos.w, 0.01), 0.0, 1.0);
	return baga_torch_color.rgb * (clamp(dot(n, d), 0.0, 1.0) * spot * f * f * baga_torch_color.a);
}
vec3 underglow(vec3 w, vec3 n) { return lamp(w, n) + baga_glow.rgb * (exp(-max(w.y - baga_glow.w, 0.0) * 0.55) * (0.62 - 0.38 * n.y)); }
vec3 finish(vec3 c, float dist) {
	c *= 1.15; c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
	return mix(baga_fog.rgb, c, exp(-dist * baga_fog.a));
}
