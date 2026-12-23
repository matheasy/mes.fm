// Layers of cut paper with a soft shadow under every edge.
float cut(vec2 p) { return .66 * lvn(p, .33, 0.) + .34 * lvn(p * 2.1 + 7., .4, 2.); }
vec3 look(vec2 uv) {
    vec2 p = uv * kSize;
    float n = cut(p), s = cut(p + vec2(-.05, .085) * kDepth), e = fwidth(n) * .8 + .0004;
    float L = floor(kLayers + .5);
    vec3 col = c1;
    for (int i = 1; i <= 10; i++) {
        if (float(i) > L) break;
        float k = float(i) / L, th = mix(.22, .80, (float(i) - .5) / L);
        col *= 1. - .42 * smoothstep(th - .05, th + .035, s) * (1. - smoothstep(th - e, th + e, n));
        vec3 sheet = pal3(k, c1, c2, c3);
        col = mix(col, sheet, smoothstep(th - e, th + e, n));
        col += .05 * (1. - smoothstep(0., .012, abs(n - th - .006)));
    }
    return col * (.975 + .05 * vn(uv * 420.));
}
