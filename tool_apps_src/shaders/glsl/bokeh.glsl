// Out-of-focus lights.
vec3 look(vec2 uv) {
    vec3 col = mx(c1 * .6, c1, smoothstep(-.6, .6, uv.y + uv.x * .4));
    float A = TAU * uPhase;
    for (int l = 0; l < 3; l++) {
        float fl = float(l), g = (1.7 + 1.25 * fl) / kSize;
        vec2 p = uv * g + fl * 19.3 + vec2(.25, .1) * fl, c0 = floor(p);
        for (int k = 0; k < 9; k++) {
            vec2 c = c0 + vec2(k % 3 - 1, k / 3 - 1);
            vec3 r = h3(c + fl * 71.), s = h3(c * 1. + 500. + fl * 31.);
            if (s.x > kMany) continue;
            vec2 o = c + .5 + (r.xy - .5) * .7 + .16 * vec2(sin(A + TAU * r.z), cos(A + TAU * s.y));
            float rad = mix(.20, .46, r.z), d = length(p - o), e = mix(.10, .015, fl * .5) + 2. * g / uResolution.y;
            float disc = smoothstep(rad, rad - e, d) * (.55 + .45 * smoothstep(rad * .35, rad, d));
            float br = .26 + .40 * (.5 + .5 * sin(A + TAU * s.z));
            vec3 c5 = s.y < .4 ? c2 : s.y < .72 ? c3 : c4;
            col += c5 * disc * br * (1. - .18 * fl);
        }
    }
    return col;
}
