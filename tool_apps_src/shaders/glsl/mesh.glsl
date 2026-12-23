// Four soft colour lights that drift around each other.
vec3 look(vec2 uv) {
    vec2 b = .42 * uAspect;
    vec2 p = uv + kWarp * .5 * (vec2(lfbm(uv * 1.6, .35), lfbm(uv * 1.6 + 9.3, .35)) - .5);
    float A = TAU * uPhase, s = 11. / kSoft;
    vec2 q1 = b * vec2(-.8 + .5 * sin(A), .7 * cos(A + .4));
    vec2 q2 = b * vec2(.75 * cos(A + 1.7), .8 * sin(A + 2.6));
    vec2 q3 = b * vec2(.7 + .5 * sin(A + 3.9), -.6 + .5 * cos(2. * A + 1.));
    vec2 q4 = b * vec2(-.3 + .8 * cos(A + 4.6), -.8 * sin(A + .9));
    vec4 k = vec4(dot(p - q1, p - q1), dot(p - q2, p - q2), dot(p - q3, p - q3), dot(p - q4, p - q4));
    k = exp(-s * k / max(.25, .5 * dot(b, b) * 4.)) + .0001;
    vec3 col = (k.x * c1 * c1 + k.y * c2 * c2 + k.z * c3 * c3 + k.w * c4 * c4) / dot(k, vec4(1.));
    return sqrt(col);
}
