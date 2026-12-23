// Lava lamp: round blobs that melt together when they come close.
vec3 look(vec2 uv) {
    float A = TAU * uPhase, f = 0.;
    float n = floor(kBlobs + .5);
    for (int i = 0; i < 14; i++) {
        if (float(i) >= n) break;
        vec3 h = h3(vec2(float(i) + 3., 17.));
        vec2 c = vec2((fract(float(i) * .618 + .21) - .5) * uAspect.x * .92 + .07 * sin(A + TAU * h.z),
                      .54 * sin((mod(float(i), 4.) > 2.5 ? 2. : 1.) * A + TAU * fract(float(i) * .7549 + .1)));
        float r = kSize * (.075 + .075 * h.y);
        vec2 d = (uv - c) * vec2(1., .88);
        f += r * r / (dot(d, d) + .0006);
    }
    f += .55 * exp(-(uv.y + .5 * uAspect.y) * 11.) + .45 * exp((uv.y - .5 * uAspect.y) * 12.);
    float y = clamp(uv.y / uAspect.y + .5, 0., 1.);
    vec3 bg = mx(c2, c1, y) + c3 * .22 * smoothstep(.15, 1., f);
    vec3 blob = mx(c3, c4, smoothstep(1., 3.6, f) * .75 + .25 * (1. - y));
    blob *= .78 + .3 * smoothstep(1., 1.5, f);
    float e = fwidth(f) + .01;
    return mix(bg, blob, smoothstep(1. - e, 1. + e, f));
}
