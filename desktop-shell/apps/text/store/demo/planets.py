"""Prints how long a year lasts on each planet."""
from dataclasses import dataclass
from math import pi, sqrt

G = 6.674e-11          # gravitational constant
SUN = 1.989e30         # mass of the sun in kg
AU = 1.496e11          # metres


@dataclass
class Planet:
    name: str
    distance: float    # from the sun, in AU

    @property
    def year(self) -> float:
        """Kepler's third law, in days"""
        a = self.distance * AU
        return 2 * pi * sqrt(a ** 3 / (G * SUN)) / 86400


PLANETS = [
    Planet("Mercury", 0.387),
    Planet("Venus", 0.723),
    Planet("Earth", 1.0),
    Planet("Mars", 1.524),
    Planet("Jupiter", 5.203),
    Planet("Saturn", 9.537),
]

if __name__ == "__main__":
    for p in PLANETS:
        print(f"{p.name:<10}{p.year:>10.1f} days")
