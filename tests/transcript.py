import json
import random
import re
import struct
import subprocess as sp
from pathlib import Path
from tempfile import TemporaryDirectory

from check import hearth

RECORDER = Path("examples/recorder.wasm")


def record(scans):
    return sp.check_output(
        ["node", "tests/record.mjs"], input=json.dumps(scans), text=True
    )


def generated():
    rng = random.Random(331094)
    for i in range(768):
        line = rng.choice([0, 1, 2, 3, 5])
        count = rng.choice([-1, 0, 1, 1, 2, 4, 17, 32, 33])
        samples = []
        if 1 <= count <= 32:
            limit = rng.choice([1200, 2200, 2201, 2999, 3000, 4095])
            samples = [rng.randint(0, limit) for _ in range(count)]
            samples[-1] = limit | rng.randrange(16) << 12
        yield {
            "line": line,
            "samples": samples,
            "count": count,
            "time": str(2**53 + 19 * i),
        }


def observations(scans):
    armed = {0, 1, 2, 3}
    for scan in scans:
        channel, count = scan["line"], scan["count"]
        if channel > 3:
            yield -1, None
        elif not 1 <= count <= 32:
            yield -2, None
        else:
            samples = [n & 4095 for n in scan["samples"]]
            peak = max(samples)
            if peak <= 2200:
                armed.add(channel)
            if peak >= 3000 and channel in armed:
                armed.remove(channel)
                mean = int(sum(samples) / len(samples) + 0.5)
                packet = struct.pack(
                    "<QHHHH", int(scan["time"]), channel, peak, mean, count
                )
                yield peak, packet.hex()
            else:
                yield 0, None


def verify_device(folder):
    assert (
        record(json.loads(Path("examples/scans.json").read_text()))
        == Path("examples/recorder.json").read_text()
    )
    scans = list(generated())
    rows = json.loads(record(scans))
    expected = list(observations(scans))
    assert [int(r[1]) for r in rows if r[0] == "return"] == [s for s, _ in expected]
    packets = [p for _, p in expected if p is not None]
    assert [r[2] for r in rows if r[0] == "expect-bytes"] == packets
    scripts = folder / "observed.json"
    scripts.write_text(json.dumps(rows))
    imports = sum(row[0] == "import" for row in rows)
    (result,) = hearth("replay", RECORDER, scripts)
    assert re.fullmatch(
        rf"verified {len(scans)} calls, {imports} imports, [0-9]+ instructions", result
    ), result
    print(result, len(packets), "packets matched the device model")


def changes(folder):
    path = folder / "faulty.json"
    good = json.loads(Path("examples/recorder.json").read_text())
    bad_import = next(
        i for i, row in enumerate(good) if row[:3] == ["import", "device", "publish"]
    )
    packet = bad_import + 1
    assert good[packet][0] == "expect-bytes"
    target = int(good[packet][1])
    edits = [
        (1, 1, "other", "expected import"),
        (1, 3, "3", "argument 0"),
        (1, -1, "4294967296", "i32"),
        (2, 1, "0xffffffff", "guest memory"),
        (2, 2, "000x", "hexadecimal"),
        (bad_import, 4, "0", "argument 1"),
        (packet, 2, good[packet][2][:-2] + "ff", f"address {target + 15}"),
        (len(good) - 1, -1, "0", "result 0"),
    ]
    for pos, index, value, error in edits:
        broken = [r.copy() for r in good]
        broken[pos][index] = value
        path.write_text(json.dumps(broken))
        r = sp.run(
            ["transfusion", "run", "--", "replay", RECORDER, path],
            check=False,
            capture_output=True,
            text=True,
        )
        assert r.returncode != 0 and not r.stdout
        assert f"row {pos + 1}:" in r.stderr and error in r.stderr, r.stderr
    print(len(edits), "deliberate drifts identified by row")


def check_interrupt():
    output = sp.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            """
        import { readFileSync } from 'node:fs'
        import assert from 'node:assert/strict'
        const rows = JSON.parse(readFileSync('examples/interrupt.json'))
        function invoke(name, ...args) {
            const row = rows.shift()
            const stop = row.indexOf("=>")
            assert.deepEqual(row.slice(0, stop), ['import', 'probe', name, ...args.map(String)])
            if (name === 'latch') return [BigInt(row[stop+1]), Number(row[stop+2])]
        }
        const probe = Object.fromEntries(['power_on','clear','latch'].map(k => [k, (...a) => invoke(k,...a)]))
        const {instance} = await WebAssembly.instantiate(readFileSync('examples/interrupt.wasm'), { probe })
        while (rows.length) {
            const [op,name,value] = rows.shift()
            assert.equal(op,'call')
            const [time, result] = instance.exports[name](Number(value))
            const [end, expected, code] = rows.shift()
            assert.equal(end,'return')
            assert.equal(time, BigInt.asIntN(64,BigInt(expected)))
            assert.equal(result,Number(code))
        }
    """,
        ]
    )
    assert output == b""
    assert hearth("replay", "examples/interrupt.wasm", "examples/interrupt.json") == [
        "verified 2 calls, 4 imports, 11 instructions"
    ]


if __name__ == "__main__":
    check_interrupt()
    with TemporaryDirectory() as work:
        verify_device(Path(work))
        changes(Path(work))
