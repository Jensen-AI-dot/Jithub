import test from 'node:test'
import assert from 'node:assert/strict'
import { checkLibraries } from '../tools/check-macos.mjs'

const system = `Jithub:
    /usr/lib/libSystem.B.dylib (compatibility version 1.0.0, current version 1.0.0)
    /System/Library/Frameworks/AppKit.framework/Versions/C/AppKit (compatibility version 45.0.0, current version 1.0.0)
    @rpath/Helper.dylib (compatibility version 1.0.0, current version 1.0.0)`

test('reject both v0.2.5 Homebrew prefixes in macOS binaries and run paths', () => {
  for (const prefix of ['/opt/homebrew','/usr/local']) {
    for (const name of ['libssl.4.dylib','libcrypto.4.dylib']) {
      const line = prefix+'/opt/openssl@4/lib/'+name+' (compatibility version 4.0.0, current version 4.0.0)'
      assert.throws(() => checkLibraries(system+'\n    '+line,''), /openssl@4/)
    }
    assert.throws(() => checkLibraries(system,'   path '+prefix+'/lib (offset 12)'), /lib/)
  }
  assert.throws(() => checkLibraries('',''))
  checkLibraries(system,'    path @executable_path/../Frameworks (offset 12)')
})
