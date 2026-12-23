// A map with height lines that keeps changing.
vec3 look(vec2 uv) {
    vec2 p = uv * kSize;
    float h = .62 * lvn(p, .34, 0.) + .28 * lvn(p * 1.9 + 4., .34, 2.) + .10 * lvn(p * 3.7 + 8., .3, 4.);
    float v = h * kLines, f = fwidth(v), d = abs(fract(v - .5) - .5) / f;
    float bold = step(mod(floor(v + .5), 5.), .5);
    float w = kWidth * (.6 + 1.1 * bold) * max(1., min(uResolution.x, uResolution.y) / 720.);
    float line = (1. - smoothstep(w - .6, w + .8, d)) * clamp(1.6 - f * 2., 0., 1.);
    vec3 col = mx(c1, c2, smoothstep(.25, .75, h));
    col *= .94 + .12 * smoothstep(-.02, .02, fract(v) - .5);
    return mix(col, c3, line * (.55 + .45 * bold));
}
