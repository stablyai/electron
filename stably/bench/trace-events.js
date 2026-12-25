// Counts trace events by process and name in a Perfetto trace. Reads only the few protobuf fields needed for that.
const { readFileSync } = require('node:fs')

function* fields(buffer) {
  let position = 0
  const varint = () => {
    let value = 0
    let factor = 1
    for (;;) {
      const byte = buffer[position++]
      value += (byte & 0x7f) * factor
      if (byte < 0x80) {
        return value
      }
      factor *= 128
    }
  }
  while (position < buffer.length) {
    const key = varint()
    const field = Math.floor(key / 8)
    const wireType = key % 8
    if (wireType === 0) {
      yield [field, varint()]
    } else if (wireType === 2) {
      const length = varint()
      yield [field, buffer.subarray(position, position + length)]
      position += length
    } else {
      position += wireType === 1 ? 8 : 4
      yield [field, null]
    }
  }
}

const SLICE_END = 2

/** @returns {Map<number, Map<string, number>>} counts by event name by process id */
exports.countTraceEvents = (file) => {
  const namesBySequence = new Map()
  const pidBySequence = new Map()
  const counts = new Map()
  for (const [field, packet] of fields(readFileSync(file))) {
    if (field !== 1) {
      continue
    }
    const parts = Object.fromEntries(fields(packet))
    const { 10: sequence, 11: trackEvent, 12: internedData, 13: flags = 0, 60: track } = parts
    // Each sequence belongs to one thread, which it starts by describing.
    const { 4: thread } = track ? Object.fromEntries(fields(track)) : {}
    if (thread) {
      pidBySequence.set(sequence, Object.fromEntries(fields(thread))[1])
    }
    if (flags & 1 || !namesBySequence.has(sequence)) {
      namesBySequence.set(sequence, new Map())
    }
    const names = namesBySequence.get(sequence)
    if (internedData) {
      for (const [kind, entry] of fields(internedData)) {
        if (kind === 2) {
          const { 1: id, 2: name } = Object.fromEntries(fields(entry))
          names.set(id, name.toString())
        }
      }
    }
    if (trackEvent) {
      const event = Object.fromEntries(fields(trackEvent))
      const name = event[23]?.toString() ?? names.get(event[10])
      if (name && event[9] !== SLICE_END) {
        const pid = pidBySequence.get(sequence)
        const byName = counts.get(pid) ?? counts.set(pid, new Map()).get(pid)
        byName.set(name, (byName.get(name) ?? 0) + 1)
      }
    }
  }
  return counts
}
