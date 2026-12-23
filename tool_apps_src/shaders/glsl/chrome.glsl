// Liquid metal: a smooth moving surface that mirrors bright and dark bands.
float surf(vec2 p) {
    p += .55 * vec2(lvn(p * .8, .35, 1.), lvn(p * .8 + 4., .35, 3.));
    return lvn(p, .30, 0.) + .32 * lvn(p * 1.9 + 3., .30, 2.);
}
vec3 look(vec2 uv) {
    vec2 p = uv * kSize, e = vec2(.012, 0.);
    float h = surf(p);
    vec2 g = vec2(surf(p + e) - h, surf(p + e.yx) - h) / e.x;
    vec3 n = normalize(vec3(-g * kDepth, 1.));
    float t = n.y + .35 * n.x + .25 * (h - .5);
    vec3 sky = mx(c2, c3, smoothstep(.02, .62, t));
    vec3 ground = mx(c1, c2, smoothstep(.0, -.95, t));
    sky = mix(sky, c2, .55 * smoothstep(.10, .0, abs(t - .42)));   // a second soft band
    vec3 col = mix(ground, sky, smoothstep(-.05, .07, t));
    float hi = pow(max(dot(n, normalize(vec3(-.45, .65, .62))), 0.), 34.);
    col = mix(col, c3, .35 * pow(1. - n.z, 2.));
    return col + hi * (.55 * c3 + .35);
}
