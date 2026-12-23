import { writeFileSync } from "node:fs"

const types = { i32: 0x7f, i64: 0x7e, f32: 0x7d, f64: 0x7c }
const view = new DataView(new ArrayBuffer(8))

const operands = {
    i32: ["0", "1", "2", "1f", "20", "7fffffff", "80000000", "ffffffff", "fffffff9", "12345678"],
    i64: ["0", "1", "3f", "40", "7fffffffffffffff", "8000000000000000", "ffffffffffffffff", "fffffffffffffff9", "123456789abcdef0", "80000000"],
    f32: ["0", "80000000", "3f800000", "bfc00000", "40200000", "4f000000", "5f000000", "7f800000", "ff800000", "7fc00000", "1", "4b000001"],
    f64: ["0", "8000000000000000", "3ff0000000000000", "bff8000000000000", "4004000000000000", "41dfffffffc00000", "c1e0000000200000", "43e0000000000000", "7ff0000000000000", "fff0000000000000", "7ff8000000000000", "36a0000000000001", "433fffffffffffff"],
}

const names = {
    test: ["eqz"],
    compare: ["eq", "ne", "lt_s", "lt_u", "gt_s", "gt_u", "le_s", "le_u", "ge_s", "ge_u"],
    floatCompare: ["eq", "ne", "lt", "gt", "le", "ge"],
    unary: ["clz", "ctz", "popcnt"],
    binary: ["add", "sub", "mul", "div_s", "div_u", "rem_s", "rem_u", "and", "or", "xor", "shl", "shr_s", "shr_u", "rotl", "rotr"],
    floatUnary: ["abs", "neg", "ceil", "floor", "trunc", "nearest", "sqrt"],
    floatBinary: ["add", "sub", "mul", "div", "min", "max", "copysign"],
}

const groups = [
    [0x45, "i32", names.test, 1, "i32"], [0x46, "i32", names.compare, 2, "i32"],
    [0x50, "i64", names.test, 1, "i32"], [0x51, "i64", names.compare, 2, "i32"],
    [0x5b, "f32", names.floatCompare, 2, "i32"], [0x61, "f64", names.floatCompare, 2, "i32"],
    [0x67, "i32", names.unary, 1, "i32"], [0x6a, "i32", names.binary, 2, "i32"],
    [0x79, "i64", names.unary, 1, "i64"], [0x7c, "i64", names.binary, 2, "i64"],
    [0x8b, "f32", names.floatUnary, 1, "f32"], [0x92, "f32", names.floatBinary, 2, "f32"],
    [0x99, "f64", names.floatUnary, 1, "f64"], [0xa0, "f64", names.floatBinary, 2, "f64"],
    [0xc0, "i32", ["extend8_s", "extend16_s"], 1, "i32"], [0xc2, "i64", ["extend8_s", "extend16_s", "extend32_s"], 1, "i64"],
]

const conversions = [
    "i32.wrap_i64", "i32.trunc_f32_s", "i32.trunc_f32_u", "i32.trunc_f64_s", "i32.trunc_f64_u",
    "i64.extend_i32_s", "i64.extend_i32_u", "i64.trunc_f32_s", "i64.trunc_f32_u", "i64.trunc_f64_s", "i64.trunc_f64_u",
    "f32.convert_i32_s", "f32.convert_i32_u", "f32.convert_i64_s", "f32.convert_i64_u", "f32.demote_f64",
    "f64.convert_i32_s", "f64.convert_i32_u", "f64.convert_i64_s", "f64.convert_i64_u", "f64.promote_f32",
    "i32.reinterpret_f32", "i64.reinterpret_f64", "f32.reinterpret_i32", "f64.reinterpret_i64",
]
const saturating = [
    "i32.trunc_sat_f32_s", "i32.trunc_sat_f32_u", "i32.trunc_sat_f64_s", "i32.trunc_sat_f64_u",
    "i64.trunc_sat_f32_s", "i64.trunc_sat_f32_u", "i64.trunc_sat_f64_s", "i64.trunc_sat_f64_u",
]

const operators = groups.flatMap(([code, type, list, arity, result]) =>
    list.map((name, i) => ({ name: `${type}.${name}`, code: [code + i], params: Array(arity).fill(type), result })))
const convert = (name, code) => ({ name, code, params: [name.match(/_([if]\d\d)/)[1]], result: name.slice(0, 3) })
operators.push(...conversions.map((name, i) => convert(name, [0xa7 + i])))
operators.push(...saturating.map((name, i) => convert(name, [0xfc, i])))

const leb = n => n < 128 ? [n] : [n & 127 | 128, ...leb(n >> 7)]
const sized = bytes => [...leb(bytes.length), ...bytes]
const reinterpret = { i32: [], i64: [], f32: [0xbe], f64: [0xbf] }
const expose = { i32: [], i64: [], f32: [0xbc], f64: [0xbd] }
const whole = { i32: "i32", i64: "i64", f32: "i32", f64: "i64" }

function moduleFor({ code, params, result }) {
    const type = [0x60, params.length, ...params.map(p => types[whole[p]]), 1, types[whole[result]]]
    const body = [0, ...params.flatMap((p, i) => [0x20, i, ...reinterpret[p]]), ...code, ...expose[result], 0x0b]
    return new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0,
        1, ...sized([1, ...type]), 3, 2, 1, 0, 7, 5, 1, 1, 97, 0, 0, 10, ...sized([1, ...sized(body)]),
    ])
}

function isNaNBits(type, bits) {
    view.setBigUint64(0, bits)
    if (type === "f64") return Number.isNaN(view.getFloat64(0))
    view.setUint32(0, Number(bits & 0xffffffffn))
    return type === "f32" && Number.isNaN(view.getFloat32(0))
}

const lists = operators.map(op => {
    const { a } = new WebAssembly.Instance(new WebAssembly.Module(moduleFor(op))).exports
    const answers = []
    const values = params => params.map(([type, hex]) => type.endsWith("64") ? BigInt.asIntN(64, BigInt("0x" + hex)) : Number("0x" + hex) | 0)
    const ask = params => {
        try {
            const found = a(...values(params))
            const bits = BigInt.asUintN(op.result.endsWith("64") ? 64 : 32, BigInt(found))
            answers.push(isNaNBits(op.result, bits) ? "nan" : bits.toString(16))
        } catch (error) {
            answers.push(/zero/.test(error.message) ? "zero" : "range")
        }
    }
    for (const x of operands[op.params[0]]) {
        if (op.params.length === 1) ask([[op.params[0], x]])
        else for (const y of operands[op.params[1]]) ask([[op.params[0], x], [op.params[1], y]])
    }
    return { ...op, answers: answers.join(" ") }
})

const golden = { operands: Object.entries(operands).map(([name, bits]) => ({ name, bits })), operators: lists }
writeFileSync(process.argv[2], JSON.stringify(golden).replaceAll('{"', '\n{"') + "\n")
console.log(`${lists.length} operators, ${lists.reduce((n, op) => n + op.answers.split(" ").length, 0)} answers`)
