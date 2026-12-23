import { load } from "./hearth.js"

const hearth = load()
let module

const verbs = {
    async open(bytes) {
        const found = (await hearth).open(bytes)
        module = bytes
        return found
    },
    async run(request) { return (await hearth).run(module, request) },
    async inspect(request) { return (await hearth).inspect(module, request) },
    async peek(request, first) { return (await hearth).peek(module, request, first) },
}

onmessage = async ({ data: { id, verb, args } }) => {
    try {
        postMessage({ id, answer: await verbs[verb](...args) })
    } catch (error) {
        postMessage({ id, error: error.message })
    }
}
