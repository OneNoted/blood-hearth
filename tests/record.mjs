import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const rows = []
let request
let memory
const device = {
  adc(channel, address, capacity) {
    const { line, samples, count } = request
    assert.equal(channel, line)
    assert.equal(capacity, 32)
    rows.push(['import', 'device', 'adc', String(channel), String(address), String(capacity), '=>', String(count)])
    if (count > 0 && count <= capacity) {
      assert.equal(samples.length, count)
      const block = Buffer.from(memory.buffer, address, count * 2)
      samples.forEach((v, i) => block.writeUInt16LE(v, 2 * i))
      rows.push(['write-bytes', String(address), block.toString('hex')])
    }
    return count
  },
  micros() {
    rows.push(['import', 'device', 'micros', '=>', request.time])
    return BigInt(request.time)
  },
  publish(address, length) {
    assert.equal(length, 16)
    const block = Buffer.from(memory.buffer, address, length)
    rows.push(['import', 'device', 'publish', String(address), String(length), '=>'])
    rows.push(['expect-bytes', String(address), block.toString('hex')])
  },
}
const { instance } = await WebAssembly.instantiate(readFileSync('examples/recorder.wasm'), { device })
memory = instance.exports.memory
const scans = JSON.parse(readFileSync(0, 'utf8'))
for (request of scans) {
  rows.push(['call', 'scan', String(request.line)])
  rows.push(['return', String(instance.exports.scan(request.line))])
}
process.stdout.write(JSON.stringify(rows, null, 2) + '\n')
