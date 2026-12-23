// Soft folds of cloth: a point is pushed sideways again and again by slow sine waves.
vec3 look(vec2 uv) {
    vec2 p = uv * kFolds;
    float A = TAU * uPhase;
    for (int i = 1; i < 6; i++) {
        float f = float(i);
        p.x += .62 / f * sin(f * 1.6 * p.y + A + f * 1.3);
        p.y += .54 / f * cos(f * 1.4 * p.x - A + f * 2.1);
    }
    float v = .5 + .5 * sin(p.x * 1.3 + p.y * 1.1);
    float s = .5 + .5 * sin(p.x * 2.6 - p.y * 1.7 + 1.);
    vec3 col = pal3(v, c1, c2, c3);
    col *= .72 + .5 * s;
    return col + c3 * pow(s, 9.) * v * kShine;
}
