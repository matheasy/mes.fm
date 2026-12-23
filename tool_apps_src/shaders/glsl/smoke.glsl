// Coloured smoke: noise pushed around by more noise.
vec3 look(vec2 uv) {
    vec2 p = uv * kSize;
    vec2 q = vec2(lfbm(p, .30), lfbm(p + vec2(5.2, 1.3), .30));
    vec2 r = vec2(lfbm(p + kSwirl * q + vec2(1.7, 9.2), .22), lfbm(p + kSwirl * q + vec2(8.3, 2.8), .22));
    float f = lfbm(p + kSwirl * r, .15);
    f = smoothstep(.22, .80, f);
    vec3 col = mx(c1, c2, f);
    col = mx(col, c3, smoothstep(.35, .75, q.x) * .75);
    col = mx(col, c4, smoothstep(.45, .8, r.y) * f);
    return col * (.55 + .75 * f);
}
