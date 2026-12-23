// Falling snow in several depths.
vec3 look(vec2 uv) {
    vec3 col = mx(c2, c1, smoothstep(-.5, .5, uv.y / uAspect.y));
    col += c3 * .05 * lfbm(uv * 2.4, .2);
    float A = TAU * uPhase, n = floor(kLayers + .5);
    for (int i = 0; i < 8; i++) {
        float f = float(i);
        if (f >= n) break;
        float k = f / max(1., n - 1.), g = floor(mix(13., 3., k) + .5), K = floor(g * mix(.6, 1., k) + 1.);
        vec2 p = uv * g;
        p.x += p.y * kWind * .45 + f * 5.31;
        float cx = floor(p.x);
        p.y += K * uPhase + h1(vec2(cx, f + 40.)) * K;
        vec2 c = vec2(cx, mod(floor(p.y), K));
        vec3 r = h3(c + f * 57.);
        vec2 o = vec2(fract(p.x), fract(p.y)) - .5 - (r.xy - .5) * .45;
        o.x -= .12 * sin(A * (r.z > .5 ? 2. : 1.) + TAU * r.y);
        float rad = kSize * mix(.10, .16, r.z), e = mix(.35, .9, k > .85 ? 1. : k * .5);
        float d = length(o);
        col += c3 * smoothstep(rad, rad * (1. - e), d) * mix(.35, .85, k) * step(.28, r.z);
    }
    return col;
}
