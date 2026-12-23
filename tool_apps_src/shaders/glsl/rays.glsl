// Turning sun rays, like an old poster.
vec3 look(vec2 uv) {
    vec2 p = uv - vec2(0., kUp * .5 * uAspect.y);
    float r = length(p) + .0001, n = floor(kRays + .5);
    float a = atan(p.y, p.x) * n + kSwirl * r * 6. + 2. * TAU * uPhase;
    float w = n / (r * min(uResolution.x, uResolution.y) * uZoom) * 1.4 + .004;
    float b = smoothstep(-w, w, sin(a)) * clamp(1.4 - w * .5, 0., 1.);
    float R = length(uAspect) * .5;
    vec3 col = mix(c1, c2, b);
    col *= 1. - .38 * smoothstep(.1, 1.15, r / R);
    return mx(col, c3, (.55 + .06 * sin(TAU * uPhase)) * exp(-r * r / (.05 * kGlow + .0001)) + .22 * exp(-r * 3.) * kGlow);
}
