// shrub_02: the model is a bare, dry twig. Its stems are 2-3 mm thick, less than a pixel from a few meters away, so the leaves
// seemed to float: here a stem is never thinner than about a pixel. The leaves, half of them dry, are turned green.
shader_type spatial;
render_mode cull_disabled, diffuse_burley;

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap_anisotropic;
uniform vec3 leaf_color : source_color = vec3(0.30, 0.42, 0.13);
uniform float leaf_green = 0.75;      // 0 = the photo, 1 = only leaf_color with the light and shade of the photo
uniform vec3 stem_color = vec3(0.42, 0.50, 0.55);   // times the photo: brown instead of red
uniform float stem_grow = 0.0005;     // m added to the radius of the stems
uniform float stem_grow_dist = 0.0003; // and more per meter from the camera

const float STEM_U = 0.165;           // the bark is the left strip of the texture

void vertex() {
	if (UV.x < STEM_U) {
		vec3 world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
		float d = min(distance(world, CAMERA_POSITION_WORLD), 60.0);
		VERTEX += NORMAL * (stem_grow + stem_grow_dist * d) / length(MODEL_MATRIX[0].xyz);
	}
}

void fragment() {
	vec3 c = texture(albedo_tex, UV).rgb;
	if (UV.x >= STEM_U) {
		float light = dot(c, vec3(0.3, 0.6, 0.1));
		c = mix(c, leaf_color * light / 0.16, leaf_green);
		BACKLIGHT = c * 0.5;
	} else {
		c *= stem_color;
	}
	ALBEDO = c;
	ROUGHNESS = 0.8;
	SPECULAR = 0.2;
	NORMAL_MAP = texture(normal_tex, UV).rgb;
}
