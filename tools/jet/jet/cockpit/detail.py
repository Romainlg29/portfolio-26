"""How finely the cockpit is made at each level of detail."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Detail:
    # 0 is the pilot's eye, 1 a phone, 2 seen from another aircraft
    level: int

    @property
    def is_hero(self):
        return self.level == 0

    @property
    def is_far(self):
        return self.level >= 2

    def pick(self, hero, near, far):
        """One of three values, by level."""
        return (hero, near, far)[min(self.level, 2)]

    def sides(self, count):
        """How many sides something round has, given the hero's count."""
        return self.pick(count, max(6, count // 2), max(6, count // 3))

    def steps(self, count):
        """How many samples a curve has, given the hero's count."""
        return self.pick(count, max(3, count // 2), max(3, count // 3))

    @property
    def bevel(self):
        """Segments across a bevel."""
        return self.pick(2, 1, 0)

    @property
    def fine_bevel(self):
        """Segments across the bevel of something smaller than a finger."""
        return self.pick(1, 0, 0)
