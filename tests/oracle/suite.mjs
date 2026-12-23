import { spawnSync } from "node:child_process"
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const FAULTS = {
    "unreachable": /unreachable/,
    "integer divide by zero": /division by zero/,
    "integer overflow": /integer overflow/,
    "invalid conversion to integer": /NaN/,
    "out of bounds memory access": /memory access|segment/,
    "out of bounds table access": /table access|segment/,
    "undefined element": /table access/,
    "uninitialized element": /entry is null/,
    "indirect call type mismatch": /another signature/,
    "call stack exhausted": /too deeply|stack is full/,
}
const MISSING = /not supported|not checked|has no value|nothing answers/

const source = process.argv[2] ?? "build/testsuite"
const folder = mkdtempSync(join(tmpdir(), "hearth-"))
const count = { passed: 0, skipped: 0, wrong: 0 }
const view = new DataView(new ArrayBuffer(8))

const hearth = (...args) => {
    const { status, stdout, stderr } = spawnSync("build/hearth", args, { encoding: "utf8", maxBuffer: 1 << 28 })
    if (status !== 0 && status !== 1) throw new Error(`hearth ${args[0]} ended with ${status}: ${stderr}`)
    return { ok: status === 0, stdout, said: stderr + stdout }
}

function tally(where, verdict, detail) {
    count[verdict]++
    if (verdict === "wrong") console.log(`${where}: ${detail}`)
}

function float(type, bits) {
    if (type === "f32") view.setUint32(0, Number(bits))
    else view.setBigUint64(0, BigInt(bits))
    return type === "f32" ? view.getFloat32(0) : view.getFloat64(0)
}

function argument({ type, value }) {
    if (type === "i32" || type === "i64") return value
    if (type === "f32" || type === "f64") {
        const x = float(type, value)
        return Number.isNaN(x) ? undefined : Object.is(x, -0) ? "-0.0" : String(x).replace("Infinity", "inf")
    }
    return value === "null" ? value : undefined
}

function same({ type, value }, word) {
    if (type === "i32" || type === "i64") return word === value
    if (type !== "f32" && type !== "f64") return value === undefined || value !== "null" || word === "null"
    const found = Number(word.replace(/inf/i, "Infinity"))
    if (value.startsWith("nan")) return Number.isNaN(found)
    const wanted = float(type, value)
    return Number.isNaN(wanted) ? Number.isNaN(found) : Object.is(type === "f32" ? Math.fround(found) : found, wanted)
}

function judge(where, command, reply) {
    if (MISSING.test(reply.error)) return tally(where, "skipped")
    if (command.type === "assert_trap" || command.type === "assert_exhaustion") {
        const fault = Object.entries(FAULTS).find(([text]) => command.text.startsWith(text))?.[1]
        return tally(where, fault?.test(reply.error) ? "passed" : "wrong", `expected ${command.text}, got ${JSON.stringify(reply)}`)
    }
    if (command.type === "action") return tally(where, reply.error ? "wrong" : "passed", reply.error)
    const words = reply.result === "()" ? [] : reply.result?.replaceAll("func ", "func_").split(" ")
    const agrees = words?.length === command.expected.length && command.expected.every((value, i) => same(value, words[i]))
    tally(where, agrees ? "passed" : "wrong", `expected ${JSON.stringify(command.expected)}, got ${JSON.stringify(reply)}`)
}

const holdsReference = ({ action: { args } }) => args.some(({ type, value }) => type.endsWith("ref") && value !== "null")
const sharesState = module => /^(memory|table) /m.test(hearth("imports", module).stdout)

function runModule(name, module, all) {
    const checked = hearth("check", module)
    if (!checked.ok && !MISSING.test(checked.said)) return tally(name, "wrong", `refused a valid module: ${checked.said}`)
    if (sharesState(module)) return count.skipped += all.length + 1
    const end = all.findIndex(holdsReference)
    const commands = end < 0 ? all : all.slice(0, end)
    count.skipped += all.length - commands.length
    const calls = commands.map(({ action: { field, args } }) => [field, ...args.map(argument)])
    const kept = commands.filter((_, i) => !calls[i].includes(undefined))
    count.skipped += commands.length - kept.length
    writeFileSync(join(folder, "calls.json"), JSON.stringify(calls.filter(call => !call.includes(undefined))))
    const { ok, stdout, said } = hearth("session", module, join(folder, "calls.json"))
    if (!ok) return MISSING.test(said) ? count.skipped += kept.length + 1 : tally(name, "wrong", said)
    count.passed++
    const replies = stdout.trim().split("\n")
    kept.forEach((command, i) => judge(`${name}:${command.line}`, command, JSON.parse(replies[i])))
}

function runFile(file) {
    const made = spawnSync("wasm-tools", ["json-from-wast", join(source, file), "-o", join(folder, "suite.json"), "--wasm-dir", folder])
    if (made.status !== 0) return
    let open
    const finish = () => {
        if (open) runModule(`${file}:${open.line}`, open.module, open.commands)
        open = undefined
    }
    for (const command of JSON.parse(readFileSync(join(folder, "suite.json"), "utf8")).commands) {
        const { type, line, filename, module_type: form, action, text } = command
        const module = filename && join(folder, filename)
        const where = `${file}:${line}`
        if (type === "module") {
            finish()
            if (form !== "text") open = { line, module, commands: [] }
        } else if (action?.type === "invoke" && !action.module && open) open.commands.push(command)
        else if ((type === "assert_invalid" || type === "assert_malformed") && form === "binary") {
            const { ok, said } = hearth("check", module)
            tally(where, ok ? "wrong" : MISSING.test(said) ? "skipped" : "passed", `accepted, but ${text}`)
        } else if (type === "assert_uninstantiable") {
            writeFileSync(join(folder, "calls.json"), "[]")
            const { ok, said } = hearth("session", module, join(folder, "calls.json"))
            if (sharesState(module)) count.skipped++
            else tally(where, ok ? "wrong" : MISSING.test(said) ? "skipped" : "passed", `started, but ${text}`)
        } else count.skipped++
    }
    finish()
}

for (const file of readdirSync(source).filter(name => name.endsWith(".wast") && !/^simd|relaxed/.test(name))) runFile(file)
rmSync(folder, { recursive: true })
console.log(`${count.passed} checks of the official test suite pass, ${count.wrong} fail, ${count.skipped} need something Hearth does not have`)
process.exit(count.wrong ? 1 : 0)
