import math
import random
from pathlib import Path
from tempfile import TemporaryDirectory

from check import node
from execute import compare


def verify(folder):
    module = folder / "interchange.wasm"
    module.write_bytes(Path("examples/interchange.wasm").read_bytes())
    rng = random.Random(440)
    requests = []
    expected = []

    def add(call, result):
        requests.append(call)
        expected.append(str(result))

    for _ in range(72):
        a, b = rng.sample(range(1, 38), 2)
        lo = rng.randrange(1380)
        hi = lo + rng.randrange(61)
        add(["cycle", a, b], math.lcm(a, b))
        add(["sort", a, b], f"{min(a, b)},{max(a, b)}")
        add(["routes", a, b, lo], int(lo % a == 0) + 2 * int(lo % b == 0))
        first = set(range(0, hi, a))
        second = set(range(0, hi, b))
        window = set(range(lo, hi))
        seats = 36 * len(first & window) + 55 * len(second & window)
        add(["count", a, b, lo, hi], f"{seats},{len(window & first & second)}")
    for mask, seats in enumerate((0, 36, 55, 91, 0)):
        add(["load", mask], seats)
    for args in [(0, 1, 1, 1), (3, 1441, 0, 20), (5, 8, 7, 6), (3, 2, 1400, 1441)]:
        add(["count", *args], "trap")
    add(["count", 8, 12, 0, 60], "563,3")
    result = node(module, requests)["values"]
    assert result == expected
    assert compare(module, requests) == 4
    print(f"Matched {len(requests)} schedule queries with Python and Node")


if __name__ == "__main__":
    with TemporaryDirectory() as work:
        verify(Path(work))
