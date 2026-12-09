// Realistic terrain: ground (top-down projection) + rock (triplanar) + snow, blended by slope,
// height and noise. Textures are photographic CC0 PBR (Poly Haven).
shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D ground_albedo : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D ground_normal : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D ground_rough : hint_default_white, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_albedo : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_normal : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_rough : hint_default_white, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D snow_albedo : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D snow_normal : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D snow_rough : hint_default_white, filter_linear_mipmap_anisotropic, repeat_enable;

uniform vec3 ground_tint = vec3(1.0);
uniform vec3 rock_tint = vec3(1.0);
uniform float ground_scale = 0.15;   // repeats per meter
uniform float rock_scale = 0.05;
uniform float snow_scale = 0.1;
uniform float slope_rock_start = 0.85;  // normal.y above this: ground
uniform float slope_rock_end = 0.68;    // below this: rock
uniform float snowline = 99999.0;
uniform float shore_level = -99999.0;
uniform float strata = 0.0;             // color strata (canyon)
uniform vec3 strata_a = vec3(1.0);
uniform vec3 strata_b = vec3(1.0);
uniform vec3 strata_c = vec3(1.0);
uniform float macro_strength = 0.25;
uniform float rock_desat = 0.0;
uniform float green_line = -99999.0;   // below this height, slopes are forested instead of bare rock
uniform vec3 forest_tint = vec3(0.06, 0.1, 0.045);
uniform float near_cut = 0.0;   // >0: don't draw near the camera (far terrain)

varying vec3 wpos;
varying vec3 wnrm;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
			mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
	float a = 0.5;
	float s = 0.0;
	for (int i = 0; i < 4; i++) {
		s += a * vnoise(p);
		p *= 2.03;
		a *= 0.5;
	}
	return s;
}
vec3 unpack_n(vec4 t) {
	vec2 xy = t.xy * 2.0 - 1.0;
	return vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy))));
}

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

// Top-down projection with two blended scales to hide tiling.
void planar(sampler2D A, sampler2D N, sampler2D R, float s, float far_t,
		out vec3 alb, out vec3 nrm, out float rough) {
	vec2 uv = wpos.xz * s;
	vec2 uv2 = wpos.xz * s * 0.23 + vec2(0.37, 0.71);
	float k = 0.3 + 0.5 * far_t;
	alb = mix(texture(A, uv).rgb, texture(A, uv2).rgb, k);
	rough = mix(texture(R, uv).r, texture(R, uv2).r, k);
	vec3 tn = normalize(mix(unpack_n(texture(N, uv)), unpack_n(texture(N, uv2)), k));
	nrm = normalize(vec3(tn.x + wnrm.x, abs(tn.z) * wnrm.y, tn.y + wnrm.z));
}

// Triplanar with "whiteout" normal blending.
void triplanar(sampler2D A, sampler2D N, sampler2D R, float s,
		out vec3 alb, out vec3 nrm, out float rough) {
	vec3 w = pow(abs(wnrm), vec3(4.0));
	w /= (w.x + w.y + w.z);
	vec2 ux = wpos.zy * s;
	vec2 uy = wpos.xz * s;
	vec2 uz = wpos.xy * s;
	alb = texture(A, ux).rgb * w.x + texture(A, uy).rgb * w.y + texture(A, uz).rgb * w.z;
	rough = texture(R, ux).r * w.x + texture(R, uy).r * w.y + texture(R, uz).r * w.z;
	vec3 tx = unpack_n(texture(N, ux));
	vec3 ty = unpack_n(texture(N, uy));
	vec3 tz = unpack_n(texture(N, uz));
	tx = vec3(tx.xy + wnrm.zy, abs(tx.z) * wnrm.x);
	ty = vec3(ty.xy + wnrm.xz, abs(ty.z) * wnrm.y);
	tz = vec3(tz.xy + wnrm.xy, abs(tz.z) * wnrm.z);
	nrm = normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z);
}

void fragment() {
	if (near_cut > 0.0 && length(wpos.xz - CAMERA_POSITION_WORLD.xz) < near_cut) {
		discard;
	}
	float dist = length(wpos - CAMERA_POSITION_WORLD);
	float far_t = smoothstep(20.0, 300.0, dist);
	float mac = fbm(wpos.xz * 0.012);
	float mac2 = fbm(wpos.xz * 0.05 + 13.0);

	vec3 ga; vec3 gn; float gr;
	planar(ground_albedo, ground_normal, ground_rough, ground_scale, far_t, ga, gn, gr);
	ga *= ground_tint * mix(1.0 - macro_strength, 1.0 + macro_strength * 0.6, mac);

	vec3 ra; vec3 rn; float rr;
	triplanar(rock_albedo, rock_normal, rock_rough, rock_scale, ra, rn, rr);
	vec3 ra2; vec3 rn2; float rr2;
	triplanar(rock_albedo, rock_normal, rock_rough, rock_scale * 0.18, ra2, rn2, rr2);
	ra = mix(ra, ra2, 0.45);
	rn = normalize(mix(rn, rn2, 0.45));
	rr = mix(rr, rr2, 0.45);
	ra = mix(ra, vec3(dot(ra, vec3(0.3, 0.59, 0.11))), rock_desat);
	ra *= rock_tint * mix(0.85, 1.1, mac2);
	if (strata > 0.0) {
		float b = wpos.y * 0.08 + fbm(wpos.xz * 0.008) * 4.0;
		vec3 band = mix(strata_a, strata_b, 0.5 + 0.5 * sin(b * 1.7));
		band = mix(band, strata_c, smoothstep(0.55, 1.0, sin(b * 0.53 + 1.0)));
		ra *= mix(vec3(1.0), band, strata);
	}

	float slope = wnrm.y + (mac2 - 0.5) * 0.12;
	float rw = 1.0 - smoothstep(slope_rock_end, slope_rock_start, slope);
	rw = max(rw, 1.0 - smoothstep(shore_level + 0.5, shore_level + 2.0, wpos.y));

	// Forested slopes (seen from a distance): dark canopy with clumps, rock only on real cliffs.
	float gl = 1.0 - smoothstep(green_line - 40.0, green_line + 40.0, wpos.y + (mac - 0.5) * 140.0);
	float fw = 0.0;
	if (gl > 0.0) {
		float cliff = 1.0 - smoothstep(0.3, 0.45, slope);
		rw = max(rw * (1.0 - gl), cliff);
		fw = gl * smoothstep(0.97, 0.8, slope) * far_t * (1.0 - cliff);
		float canopy = fbm(wpos.xz * 0.11 + 5.0);
		ga = mix(ga, forest_tint * mix(0.45, 1.5, canopy) * mix(0.85, 1.15, mac2), fw);
		gr = mix(gr, 0.9, fw);
	}

	vec3 alb = mix(ga, ra, rw);
	vec3 n = normalize(mix(gn, rn, rw));
	float r = mix(gr, rr, rw);

	float sw = smoothstep(snowline - 25.0, snowline + 25.0, wpos.y + (mac2 - 0.5) * 90.0)
			* smoothstep(0.45, 0.7, wnrm.y);
	if (sw > 0.001) {
		vec3 sa; vec3 sn; float sr;
		planar(snow_albedo, snow_normal, snow_rough, snow_scale, far_t, sa, sn, sr);
		alb = mix(alb, sa, sw);
		n = normalize(mix(n, sn, sw));
		r = mix(r, sr, sw);
	}

	ALBEDO = alb;
	ROUGHNESS = r;
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
}
