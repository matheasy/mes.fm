// A neon floor that rolls towards you, with a striped sun on the horizon.
float gl1(float v, float w) {
    float f = fwidth(v), d = abs(fract(v - .5) - .5);
    return mix(1. - smoothstep(w, w + f * 1.4, d), 2. * w, clamp(f * 1.6 - .3, 0., 1.));
}
vec3 look(vec2 uv) {
    float h = -.06 * uAspect.y, y = uv.y - h;
    vec3 sky = mx(c2 * .55, c1, smoothstep(0., .5 * uAspect.y, y));
    float st = h1(floor(uv * 170.));
    vec2 sd = fract(uv * 170.) - .5;
    sky += step(.9955, st) * exp(-dot(sd, sd) * 16.) * smoothstep(.05, .3, y) * .8;
    vec2 sc = uv - vec2(0., h + kSun * .62);
    float r = length(sc) / kSun, e = 1.5 / min(uResolution.x, uResolution.y) / kSun / uZoom;
    float v = sc.y / kSun;
    float band = fract(v * 5.5), cutw = clamp(.55 - .62 * (v + .75), 0., 1.) * step(v, .25);
    float stripe = smoothstep(cutw - e * 6., cutw + e * 6., band + step(cutw, .001));
    sky += c3 * .42 * exp(-max(r - 1., 0.) * 3.2) * step(0., y);
    sky = mix(sky, mx(c4, c3, smoothstep(.75, -.65, v)), smoothstep(1. + e, 1. - e, r) * stripe);
    float z = .22 / max(-y, .0008);
    vec2 g = vec2(uv.x * z * 4., z * 1.6 + uPhase * 6.) * kLines;
    g.y = (z * 1.6) * kLines + uPhase * 6.;
    float fade = exp(-z * .16);
    float l = max(gl1(g.x, .018), gl1(g.y, .022));
    float soft = exp(-7. * abs(fract(g.x - .5) - .5)) + exp(-7. * abs(fract(g.y - .5) - .5));
    vec3 fl = c1 * .55 + c2 * (l * 1.15 + .16 * soft) * fade + c2 * .30 * exp(y * 9.);
    float ee = 1. / uResolution.y / uZoom;
    vec3 col = mix(fl, sky, smoothstep(-ee, ee, y));
    return col + c2 * .55 * exp(-abs(y) * 42.);
}
