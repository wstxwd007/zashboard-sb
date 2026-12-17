import { probeNative } from './protocol.mjs'

// No default remote address, no password on command line or in output.
const base = process.argv[2]
if (!base) {
  console.error('Usage: node test/native-api/probe.mjs http://HOST:PORT [samples]')
  process.exitCode = 2
} else {
  try {
    const result = await probeNative({
      base,
      secret: process.env.SINGBOX_NATIVE_SECRET || '',
      samples: Number(process.argv[3] || 3),
    })
    console.log(JSON.stringify(result, null, 2))
  } catch (error) {
    // Error output deliberately excludes the endpoint and token.
    console.error(`Native read-only probe failed: ${error instanceof Error ? error.message : 'unknown error'}`)
    process.exitCode = 1
  }
}
