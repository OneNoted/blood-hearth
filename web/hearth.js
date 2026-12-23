const encoder = new TextEncoder()
const decoder = new TextDecoder()

export async function load(source = new URL("hearth.wasm", import.meta.url)) {
    const bytes = source instanceof URL || typeof source === "string" ? await (await fetch(source)).arrayBuffer() : source
    return new Hearth(await WebAssembly.compile(bytes))
}

class Hearth {
    #module
    #exports

    constructor(module) {
        this.#module = module
        this.#start()
    }

    open(module) { return this.#ask("hearth_open", [module]) }
    disassemble(module, index) { return this.#ask("hearth_disasm", [module], [index]) }
    run(module, request) { return this.#ask("hearth_run", [module, request]) }
    inspect(module, request) { return this.#ask("hearth_inspect", [module, request]) }
    peek(module, request, first) { return this.#ask("hearth_peek", [module, request], [first]) }

    #start() {
        this.#exports = new WebAssembly.Instance(this.#module, {}).exports
        this.#exports.__wasm_call_ctors?.()
    }

    #allocate(size) {
        const at = this.#exports.blood_alloc(size, 16) >>> 0
        if (!at) throw new Error("Not enough memory for this module")
        return at
    }

    #ask(name, inputs, numbers = []) {
        const held = []
        const hold = size => {
            const at = this.#allocate(size)
            held.push([at, size])
            return at
        }
        try {
            const given = inputs.flatMap(input => {
                const bytes = typeof input === "string" ? encoder.encode(input) : new Uint8Array(input)
                const at = hold(Math.max(1, bytes.length))
                new Uint8Array(this.#exports.memory.buffer, at, bytes.length).set(bytes)
                return [at, bytes.length]
            })
            let room = 1 << 16
            for (;;) {
                const at = hold(room)
                const size = this.#exports[name](...given, ...numbers, at, room) >>> 0
                if (size > room) {
                    room = size
                    continue
                }
                const answer = JSON.parse(decoder.decode(new Uint8Array(this.#exports.memory.buffer, at, size)))
                if (answer.error !== undefined) throw new Refusal(answer.error)
                return answer
            }
        } catch (error) {
            if (error instanceof WebAssembly.RuntimeError) {
                held.length = 0
                this.#start()
            }
            throw error
        } finally {
            for (const [at, size] of held) this.#exports.blood_free(at, size)
        }
    }
}

export class Refusal extends Error {}

export const callOf = (name, args = []) => JSON.stringify([name, ...args.map(String)])
