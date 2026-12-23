// A sheet of dots that swell as waves pass under them.
vec3 look(vec2 uv) {
    float a = .7853982 * kTurn;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * uv * kCount;
    vec2 c = floor(p) + .5, o = p - c, q = c / kCount;
    float A = TAU * uPhase;
    float w = .5 + .25 * sin(length(q - vec2(.35, .2)) * 11. - A) + .25 * sin(length(q + vec2(.5, .35)) * 8. - A + 2.);
    w = mix(w, .5 + .5 * sin(q.x * 5. + q.y * 7. + A), .3);
    float r = mix(.07, .47, w * w * (3. - 2. * w)) * kSize, e = fwidth(p.x) * 1.1;
    vec3 col = mx(c1, c1 * .7, clamp(length(uv), 0., 1.));
    return mix(col, mx(c2, c3, w), 1. - smoothstep(r - e, r + e, length(o)));
}
