import test from 'node:test'
import assert from 'node:assert/strict'
import { nativeLogView } from '../src/assembly/driver/native-log-view.ts'

test('native log level filtering includes severe messages and excludes verbose ones', () => {
  assert.deepEqual(nativeLogView({ level: 2, message: 'error' }, 'info'), { type: 'error', payload: 'error' })
  assert.deepEqual(nativeLogView({ level: 3, message: 'warning' }, 'warning'), { type: 'warning', payload: 'warning' })
  assert.equal(nativeLogView({ level: 5, message: 'debug' }, 'info'), undefined)
  assert.equal(nativeLogView({ level: 0, message: 'panic' }, 'silent'), undefined)
  assert.equal(nativeLogView({ level: 99, message: 'unknown' }, 'trace'), undefined)
})
