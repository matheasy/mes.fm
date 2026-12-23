// An endless tunnel of light rings.
vec3 look(vec2 uv) {
    float A = TAU * uPhase;
    vec2 p = uv - .06 * vec2(sin(A), cos(A));
    float r = length(p) + .0001, a = atan(p.y, p.x), l = log(r);
    float n = floor(kSides + .5);
    float wob = .10 * sin(a * 3. + A) + .06 * sin(a * 5. - A + l * 2.);
    float z = (l + wob) * kRings - 3. * uPhase;
    float ring = pow(.5 + .5 * cos(TAU * z), 7.);
    float side = pow(.5 + .5 * cos(a * n + kTwist * l * 3. + A), 10.);
    vec3 c = mx(c2, c3, .5 + .5 * sin(a + l * 1.4 + A));
    c = mx(c, c4, .5 + .5 * sin(a * 2. - l * 2. - A));
    float far = smoothstep(.0, .34, r);
    vec3 col = c1 * (.45 + .55 * far);
    col += c * (ring * .95 + side * .32 + .55 * ring * side) * far;
    return col + c4 * .28 * exp(-r * 13.);
}
