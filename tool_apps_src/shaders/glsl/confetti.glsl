// Turning pieces of paper that fall for ever.
vec3 look(vec2 uv) {
    vec3 col = mx(c1, c1 * .62, clamp(dot(uv, uv) * 1.6, 0., 1.));
    float A = TAU * uPhase;
    for (int l = 0; l < 4; l++) {
        float fl = float(l), g = floor((9. - 1.7 * fl) / kSize + .5), K = floor(g * (.7 + .12 * fl) + 1.);
        vec2 p = uv * g;
        p.x += fl * 7.77;
        float cx = floor(p.x);
        p.y += K * uPhase + h1(vec2(cx, fl + 90.)) * K;
        vec2 c = vec2(cx, mod(floor(p.y), K));
        vec3 r = h3(c + fl * 91.), s = h3(c + fl * 33. + 700.);
        if (s.z > kMany) continue;
        vec2 o = fract(p) - .5 - (r.xy - .5) * .3;
        o.x -= .09 * sin(A + TAU * r.z);
        float t = TAU * r.z + A * (s.x > .5 ? 1. : -1.), cs = cos(t), sn = sin(t);
        o = mat2(cs, -sn, sn, cs) * o;
        float fp = cos(A * (s.y > .5 ? 3. : 2.) + TAU * s.x);
        vec2 b = vec2(.17, .10 * max(abs(fp), .08));
        vec2 q = abs(o) - b;
        float e = g / uResolution.y / uZoom * 1.2 + .02 * (3. - fl) * .4;
        float m = s.y < .25 ? length(o / vec2(.13, .13 * max(abs(fp), .08))) - 1. : max(q.x, q.y) / .1;
        vec3 pc = r.x < .34 ? c2 : r.x < .67 ? c3 : c4;
        pc *= (.62 + .38 * abs(fp)) * (fp > 0. ? 1. : .78) * mix(.6, 1., fl / 3.);
        col = mix(col, pc, 1. - smoothstep(-e * 5., e * 5., m));
    }
    return col;
}
