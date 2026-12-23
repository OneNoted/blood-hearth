import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const rounds = Number(process.argv[2] ?? 300)
const first = Number(process.argv[3] ?? 1)
const folder = mkdtempSync(join(tmpdir(), "hearth-"))
const file = name => join(folder, name)

function randomBytes(seed, length) {
    let state = seed * 0x9e3779b9 >>> 0
    return Uint8Array.from({ length }, () => {
        state = state + 0x6d2b79f5 >>> 0
        let t = Math.imul(state ^ state >>> 15, 1 | state)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return t >>> 24
    })
}

const off = ["simd", "relaxed-simd", "threads", "exceptions", "gc", "memory64", "tail-call", "custom-page-sizes",
    "extended-const", "wide-arithmetic", "shared-everything-threads"].flatMap(name => [`--${name}-enabled`, "false"])
const shape = ["--ensure-termination", "--canonicalize-nans", "true", "--export-everything", "true", "--max-imports", "0",
    "--max-memories", "1", "--memory-max-size-required", "true", "--max-memory32-bytes", "4194304", "--max-table-elements", "4096", "--min-types", "4", "--min-funcs", "8", "--generate-custom-sections", "false",
    "--max-type-size", "200", ...off]

const run = (program, args) => spawnSync(program, args, { encoding: "utf8", maxBuffer: 1 << 26 })
const samples = { i32: [0, 1, -7, 65535], i64: [0n, 3n, -1n], f32: [0, 1.5, -2], f64: [0, -0.5, 1e9] }

function agree(text, value) {
    if (value === undefined) return text === "()"
    const values = Array.isArray(value) ? value : [value]
    const words = text.replaceAll("func ", "func_").split(" ")
    return words.length === values.length && values.every((v, i) => {
        if (typeof v === "bigint") return words[i] === String(v)
        if (typeof v === "number") return Object.is(Number(words[i].replace(/^inf$/i, "Infinity").replace(/^-inf$/i, "-Infinity")), v) || Object.is(Math.fround(Number(words[i])), v) || Number.isNaN(v) && /nan/i.test(words[i])
        return (v === null) === (words[i] === "null")
    })
}

function compareCalls(seed, bytes) {
    let instance
    const module = new WebAssembly.Module(bytes)
    const exported = run("build/hearth", ["exports", file("m.wasm")]).stdout.split("\n").filter(line => line.startsWith("func"))
    try { instance = new WebAssembly.Instance(module) } catch { instance = null }
    const calls = exported.map((line, i) => {
        const name = JSON.parse(line.match(/^func \d+ ("(?:[^"\\]|\\.)*")/)[1])
        const params = line.match(/" \(([^)]*)\) ->/)[1].split(", ").filter(Boolean)
        return { name, args: params.map((type, j) => samples[type]?.[(seed + i + j) % samples[type].length] ?? null) }
    })
    writeFileSync(file("calls.json"), JSON.stringify(calls.map(c => [c.name, ...c.args.map(String)])))
    const outcome = run("build/hearth", ["session", file("m.wasm"), file("calls.json")])
    if (!instance) {
        if (outcome.status !== 1) throw new Error("V8 cannot start this module, Hearth can")
        return 0
    }
    if (outcome.status !== 0) throw new Error(outcome.stderr)
    const lines = outcome.stdout.trim().split("\n")
    calls.forEach((call, i) => {
        const line = JSON.parse(lines[i])
        let expected
        try { expected = { value: instance.exports[call.name](...call.args) } } catch (error) { expected = { trap: error.message } }
        const same = expected.trap ? line.error : line.result !== undefined && agree(line.result, expected.value)
        if (!same) throw new Error(`${call.name}(${call.args}): V8 ${expected.trap ?? expected.value}, Hearth ${lines[i]}`)
    })
    return calls.length
}

function compareVerdict(seed, bytes) {
    const noise = randomBytes(seed + 7919, 64)
    const damaged = bytes.slice()
    for (let i = 0; i <= noise[0] % 3; i++) damaged[8 + (noise[4 * i + 1] | noise[4 * i + 2] << 8) % (bytes.length - 8)] = noise[4 * i + 3]
    writeFileSync(file("m.wasm"), damaged)
    const { status, stderr, stdout } = run("build/hearth", ["check", file("m.wasm")])
    if (status !== 0 && status !== 1) throw new Error(`hearth check ended with ${status}: ${stderr}`)
    const unsupported = /not supported|not checked/.test(stderr + stdout)
    const valid = WebAssembly.validate(damaged)
    if (!unsupported && valid !== (status === 0)) throw new Error(`V8 says ${valid ? "valid" : "invalid"}, Hearth says ${stderr || stdout}`)
    return valid
}

let calls = 0, valid = 0, failures = 0
for (let seed = first; seed < first + rounds; seed++) {
    writeFileSync(file("seed"), randomBytes(seed, 24576))
    const made = run("wasm-tools", ["smith", ...shape, file("seed"), "-o", file("m.wasm")])
    if (made.status !== 0) continue
    const bytes = readFileSync(file("m.wasm"))
    try {
        calls += compareCalls(seed, bytes)
        for (let i = 0; i < 4; i++) valid += compareVerdict(seed * 31 + i, bytes)
    } catch (error) {
        failures++
        console.log(`seed ${seed}: ${error.message}`)
    }
}
rmSync(folder, { recursive: true })
console.log(`${rounds} modules, ${calls} calls, ${rounds * 4} damaged copies of which ${valid} stay valid, ${failures} differences`)
process.exit(failures ? 1 : 0)
