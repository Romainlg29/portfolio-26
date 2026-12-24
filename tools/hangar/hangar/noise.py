"""Seamless noise for the textures."""

import numpy


def tileable(pixels, seed, power=1.0, stretch=(1.0, 1.0)):
    """Noise of mean 0 and deviation 1 that repeats. More power is softer."""
    random = numpy.random.default_rng(seed)
    spectrum = numpy.fft.fft2(random.standard_normal((pixels, pixels)))
    up = numpy.fft.fftfreq(pixels)[:, None] * pixels * stretch[1]
    across = numpy.fft.fftfreq(pixels)[None, :] * pixels * stretch[0]
    distance = numpy.hypot(up, across)
    distance[0, 0] = 1
    spectrum /= distance**power
    spectrum[0, 0] = 0
    field = numpy.fft.ifft2(spectrum).real
    return field / field.std()


def scratches(pixels, seed, count):
    """Thin straight marks from 0 to 1 that repeat at the edges."""
    random = numpy.random.default_rng(seed)
    marks = numpy.zeros((pixels, pixels))
    for _ in range(count):
        length = int(pixels * random.uniform(0.05, 0.35))
        angle = random.uniform(0, numpy.pi)
        steps = numpy.arange(length)
        across = (random.uniform(0, pixels) + numpy.cos(angle) * steps).astype(int) % pixels
        up = (random.uniform(0, pixels) + numpy.sin(angle) * steps).astype(int) % pixels
        fade = numpy.sin(numpy.pi * steps / max(length - 1, 1))
        marks[up, across] = numpy.maximum(marks[up, across], fade * random.uniform(0.2, 0.9))
    return marks
