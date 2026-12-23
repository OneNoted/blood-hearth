const TYPES = { i32: "32-bit integer", i64: "64-bit integer", f32: "32-bit float", f64: "64-bit float" }

const PLAIN = {
    unreachable: "Stops the run on purpose. Compilers put it where the code must never arrive.",
    nop: "Does nothing.",
    block: "Opens a block. A branch to it jumps to its end.",
    loop: "Opens a loop. A branch to it jumps back here.",
    if: "Takes the top value. If it is 0, jumps to the else or the end.",
    else: "The first half is done, so this jumps over the second one.",
    end: "Closes a block, a loop, an if or the function.",
    return: "Leaves this function and hands the top values to its caller.",
    call: (to, { name, taken }) => `Calls ${name(to)}${taken ? " and hands it the values it takes" : ""}.`,
    call_indirect: "Takes a number, looks up that entry in a table of functions and calls it.",
    br: (_, { target }) => `Jumps ${place(target)}.`,
    br_if: (_, { target }) => `Takes the top value. Unless it is 0, jumps ${place(target)}.`,
    br_table: "Takes a number and jumps to the place listed under it, like a switch.",
    drop: "Throws the top value away.",
    select: "Takes three values. Keeps the first if the last is not 0, otherwise the second.",
    "local.get": to => `Copies local ${to} onto the stack.`,
    "local.set": to => `Moves the top value into local ${to}.`,
    "local.tee": to => `Copies the top value into local ${to} and leaves it on the stack.`,
    "global.get": to => `Copies global ${to} onto the stack.`,
    "global.set": to => `Moves the top value into global ${to}.`,
    "memory.size": "Puts the size of the memory on the stack, in pages of 64 KiB.",
    "memory.grow": "Takes a number of pages to add. Leaves the old size, or -1 if that failed.",
    "memory.copy": "Copies bytes inside the memory. Takes the target, the source and the length.",
    "memory.fill": "Fills memory with one byte. Takes the target, the byte and the length.",
    "memory.init": "Copies bytes from the file into memory. Takes the target, the source and the length.",
    "data.drop": "Gives up a data segment that is no longer needed.",
    "elem.drop": "Gives up a table segment that is no longer needed.",
    "table.get": "Takes an index and leaves that table entry.",
    "table.set": "Takes an index and a reference, and stores the reference in the table.",
    "table.size": "Puts the number of table entries on the stack.",
    "table.grow": "Takes a reference and a count, and adds that many entries to the table.",
    "table.fill": "Writes one reference into a range of table entries.",
    "table.copy": "Copies a range of table entries.",
    "table.init": "Copies table entries from the file into the table.",
    "ref.null": "Puts an empty reference on the stack.",
    "ref.is_null": "Takes a reference. Leaves 1 if it is empty, otherwise 0.",
    "ref.func": to => `Puts a reference to function ${to} on the stack.`,
}

const TYPED = {
    const: (type, value) => `Puts the ${TYPES[type]} ${value} on the stack.`,
    eqz: "Leaves 1 if the value is 0, otherwise 0.",
    eq: "Leaves 1 if the two values are equal, otherwise 0.",
    ne: "Leaves 1 if the two values differ, otherwise 0.",
    lt: "Leaves 1 if the lower value is smaller than the top one, otherwise 0.",
    gt: "Leaves 1 if the lower value is greater than the top one, otherwise 0.",
    le: "Leaves 1 if the lower value is at most the top one, otherwise 0.",
    ge: "Leaves 1 if the lower value is at least the top one, otherwise 0.",
    add: "Adds the top two values.",
    sub: "Takes two values and subtracts the top one from the one below.",
    mul: "Multiplies the top two values.",
    div: "Takes two values and divides the lower one by the top one.",
    rem: "Takes two values and leaves the remainder of the lower divided by the top one.",
    and: "Keeps the bits that are set in both values.",
    or: "Keeps the bits that are set in either value.",
    xor: "Keeps the bits that differ between the two values.",
    shl: "Shifts the lower value left by as many bits as the top one says.",
    shr: "Shifts the lower value right by as many bits as the top one says.",
    rotl: "Rotates the bits of the lower value left, as far as the top one says.",
    rotr: "Rotates the bits of the lower value right, as far as the top one says.",
    clz: "Counts the zero bits at the high end.",
    ctz: "Counts the zero bits at the low end.",
    popcnt: "Counts the bits that are 1.",
    abs: "Drops the sign.",
    neg: "Flips the sign.",
    ceil: "Rounds up to a whole number.",
    floor: "Rounds down to a whole number.",
    trunc: "Cuts off the fraction.",
    nearest: "Rounds to the nearest whole number, halves to the even one.",
    sqrt: "Takes the square root.",
    min: "Keeps the smaller of two values.",
    max: "Keeps the larger of two values.",
    copysign: "Gives the lower value the sign of the top one.",
    wrap: "Keeps the low 32 bits of a 64-bit integer.",
    extend: type => `Widens the low bits to a ${TYPES[type]}.`,
    convert: type => `Turns an integer into a ${TYPES[type]}.`,
    demote: "Rounds a 64-bit float to 32 bits.",
    promote: "Widens a 32-bit float to 64 bits.",
    reinterpret: type => `Reads the same bits as a ${TYPES[type]}.`,
    load: "Takes an address and leaves the value stored there in memory.",
    store: "Takes an address and a value, and writes the value into memory.",
}

const CAST = "Turns a float into an integer and cuts off the fraction."
const place = target => !target ? "out of a block" : target.back ? `back to byte ${target.at}` : `ahead to byte ${target.at}`
const signed = { s: " Reads them as signed.", u: " Reads them as unsigned." }

export function explain(op, context = {}) {
    const [name, ...rest] = op.split(" ")
    const [type, verb] = name.split(".")
    const told = PLAIN[name]
    if (told) return typeof told === "string" ? told : told(rest[0], context)
    const base = verb?.match(/^[a-z]+/)[0]
    if (base === "trunc" && type[0] === "i") return CAST
    const typed = TYPED[base]
    if (!typed) return ""
    const text = typeof typed === "string" ? typed : typed(type, rest[0])
    const sign = /^(lt|gt|le|ge|div|rem)_([su])$/.exec(verb)?.[2]
    return text + (sign ? signed[sign] : "")
}

export function outline(code) {
    const open = []
    const lines = code.map(({ at, op, hits }) => {
        const [name, depth] = op.split(" ")
        const scope = name === "end" || name === "else" ? open.pop() : undefined
        if (scope) scope.at = scope.back ? scope.at : at
        const line = { at, op, hits, depth: open.length, target: undefined }
        if (name === "br" || name === "br_if") line.target = open[open.length - 1 - depth]
        if (name === "block" || name === "if" || name === "loop") open.push({ at, back: name === "loop" })
        if (name === "else") {
            const rest = { at, back: false }
            scope.after = rest
            open.push(rest)
        }
        return line
    })
    const last = code.at(-1)?.at
    for (const line of lines) {
        while (line.target?.after) line.target = line.target.after
        if (!line.target && /^br(_if)? /.test(line.op)) line.target = { at: last, back: false }
    }
    return lines
}
