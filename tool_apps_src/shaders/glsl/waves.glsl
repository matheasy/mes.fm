// Rows of slow waves, each a little darker than the one behind.
vec3 look(vec2 uv) {
    float y = uv.y / uAspect.y, A = TAU * uPhase, L = floor(kRows + .5);
    vec3 col = mx(c2, c1, smoothstep(-.2, .5, y));
    vec2 sun = vec2(.22 * uAspect.x, .24 * uAspect.y);
    float ds = length(uv - sun);
    col = mx(col, c4, .85 * exp(-ds * 5.5));
    col = mix(col, mix(c4, vec3(1.), .35), smoothstep(.075, .071, ds));
    for (int i = 0; i < 9; i++) {
        float f = float(i);
        if (f >= L) break;
        float k = (f + 1.) / L, d = mod(f, 2.) < .5 ? 1. : -1.;
        float h = .12 - .56 * (f + .3) / L;
        h += kHeight * (.050 * sin(uv.x * (3.1 + f * .7) + d * A + f * 1.9)
                      + .026 * sin(uv.x * (6.3 - f * .4) - d * A + f * 4.1)
                      + .010 * sin(uv.x * 13. + 2. * d * A + f)) / uAspect.y;
        float g = h - y, e = 1.2 / uResolution.y / uZoom;
        col *= 1. - .22 * smoothstep(-.06, 0., g) * (1. - smoothstep(-e, e, g));
        vec3 w = mx(c2, c3, k) * (1. - .35 * smoothstep(0., .5, g));
        w += .16 * c4 * exp(-g * 60.) * (1. - k * .6);
        col = mix(col, w, smoothstep(-e, e, g));
    }
    return col;
}
