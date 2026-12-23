// Flying through stars. Every layer starts far away, grows and fades out past you.
vec3 look(vec2 uv) {
    vec3 col = mx(c1, c2, .55 * smoothstep(.35, .85, lfbm(uv * 2.1 + 3., .10)));
    float n = floor(kLayers + .5);
    for (int i = 0; i < 16; i++) {
        if (float(i) >= n) break;
        float d = fract(float(i) / n + uPhase);
        float s = 13. * pow(.036, d);
        float a = float(i) * 2.4;
        vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * uv * s + float(i) * 37.7;
        vec2 c = floor(p), f = fract(p) - .5;
        vec3 r = h3(c + 11.);
        vec2 o = f - (r.xy - .5) * .62;
        float q = length(o), sz = kSize * mix(.028, .012, d) * (.5 + r.z);
        float g = sz * sz / (q * q + sz * sz * .25) * smoothstep(.45, .1, q);
        float ray = exp(-abs(o.x) * 60. / kSize) * exp(-abs(o.y) * 9.) + exp(-abs(o.y) * 60. / kSize) * exp(-abs(o.x) * 9.);
        g += ray * .28 * step(.72, r.z) * smoothstep(.42, .1, q);
        float fade = smoothstep(0., .35, d) * smoothstep(1., .82, d);
        col += mix(c3, c4, fract(r.z * 7.3)) * g * fade * step(.32, r.z);
    }
    return col;
}
