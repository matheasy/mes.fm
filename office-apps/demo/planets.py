"""Weights on other planets."""

GRAVITY = {          # metres per second squared
    "Mercury": 3.7,
    "Venus": 8.87,
    "Earth": 9.81,
    "Mars": 3.71,
    "Jupiter": 24.79,
    "Saturn": 10.44,
}


def weight(mass, planet="Earth"):
    """Weight in newtons for a mass in kilograms."""
    return mass * GRAVITY[planet]


def table(mass):
    for name, g in sorted(GRAVITY.items()):
        n = weight(mass, name)
        print(f"{name:10} {n:8.1f} N")


if __name__ == "__main__":
    table(60)
    ratio = weight(1, "Mars") / weight(1)
    print("Mars is", round(ratio, 2), "of Earth")
