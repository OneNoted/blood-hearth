import { readFileSync } from 'node:fs'

const module = new WebAssembly.Module(readFileSync(process.argv[2]))
const imports = WebAssembly.Module.imports(module)
const exports = WebAssembly.Module.exports(module)
const result = { imports, exports }
if (imports.length === 0) {
  const instance = new WebAssembly.Instance(module)
  const calls = JSON.parse(readFileSync(0, 'utf8'))
  result.values = calls.map(([name, ...args]) => {
    const values = args.map(a => typeof a === 'string' ? BigInt(a) : a)
    try {
      return String(instance.exports[name](...values))
    } catch (fault) {
      if (fault instanceof WebAssembly.RuntimeError) return 'trap'
      throw fault
    }
  })
}
console.log(JSON.stringify(result))
