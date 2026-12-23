// Hexagon tiles that rise and sink.
vec3 look(vec2 uv) {
    vec2 p = uv * kSize, s = vec2(1., 1.7320508);
    vec2 a = mod(p, s) - s * .5, b = mod(p - s * .5, s) - s * .5;
    vec2 g = dot(a, a) < dot(b, b) ? a : b, id = p - g;
    float A = TAU * uPhase, r = h1(floor(id * 2. + .5) + 60.);
    float h = .5 + .5 * sin(A + TAU * r);
    h = mix(h, .5 + .5 * sin(A + (id.x * .9 + id.y * .6) * 3. / sqrt(kSize)), .55);
    float d = .5 - max(abs(g.x), dot(abs(g), vec2(.5, .8660254)));
    float e = fwidth(p.x) * 1.2;
    vec3 col = pal3(h, c1, c2, c3);
    col *= .82 + .42 * dot(g, vec2(-.5, .8)) * (.4 + h);
    col *= mix(1., .80 + .2 * smoothstep(.0, .13, d), .9);
    float ln = 1. - smoothstep(kGap * .06, kGap * .06 + e, d);
    col = mix(col, c4 * (.18 + .82 * h * h), ln * step(.001, kGap));
    return col;
}
