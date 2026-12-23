// Glowing threads that swing together.
vec3 look(vec2 uv) {
    float A = TAU * uPhase, n = floor(kCount + .5);
    float x = uv.x / uAspect.x;
    vec3 col = mx(c1, c1 * .45, clamp(length(uv) * 1.1, 0., 1.));
    vec3 sum = vec3(0.);
    for (int i = 0; i < 30; i++) {
        float f = float(i);
        if (f >= n) break;
        float k = f / max(1., n - 1.);
        float env = .25 + .75 * pow(cos(x * 2.7), 2.);
        float y = kSwing * env * (.17 * sin(uv.x * 2.6 + A + k * 2.6) + .10 * sin(uv.x * 4.7 - A + k * 4.4)
                 + .035 * sin(uv.x * 9.1 + 2. * A + k * 7.));
        float d = abs(uv.y - y - (k - .5) * .16);
        vec3 c = k < .5 ? mx(c2, c3, k * 2.) : mx(c3, c4, k * 2. - 1.);
        sum += c * (.0016 * kGlow / (d + .0022) + .020 * kGlow * exp(-d * 26.));
    }
    return col + (1. - exp(-sum * 1.15));
}
