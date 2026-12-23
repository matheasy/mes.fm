// Bars that jump like a music display. (They do not listen to the sound: the movement repeats.)
vec3 look(vec2 uv) {
    float A = TAU * uPhase, n = floor(kBars + .5);
    float x = (uv.x * uZoom / uAspect.x + .5) * n, id = floor(x);
    vec3 col = mx(c1, c1 * .5, clamp(length(uv / uAspect) * 1.2, 0., 1.));
    float base = -.16 * uAspect.y;
    vec3 r = h3(vec2(id, 5.)), s = h3(vec2(id, 9.));
    float k = (id + .5) / n, env = .35 + .65 * pow(sin(3.14159 * clamp(k, 0., 1.)), .8);
    float v = .30 + .26 * sin(A * floor(2. + r.x * 3.) + TAU * r.y) + .20 * sin(A * floor(3. + s.x * 4.) + TAU * s.y)
            + .22 * sin(A * 2. + k * 9.) ;
    float H = .05 + kTall * .56 * uAspect.y * env * max(v, .02);
    float cw = uAspect.x / n / uZoom, hw = cw * .5 * (1. - kGap), rr = min(hw, .012);
    float y = uv.y - base, up = step(0., y), yy = abs(y) - .006;
    vec2 q = vec2(abs((fract(x) - .5) * cw), abs(yy - H * .5)) - vec2(hw, H * .5) + rr;
    float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - rr, e = 1. / min(uResolution.x, uResolution.y) / uZoom;
    vec3 bc = pal3(clamp(yy / (.5 * uAspect.y), 0., 1.), c2, c3, c4);
    float m = (1. - smoothstep(-e, e, d)) * step(0., x) * step(x, n);
    col += bc * .16 * exp(-max(d, 0.) * 22.) * up;
    return mix(col, bc, m * mix(.20 * exp(-yy * 5.), 1., up));
}
