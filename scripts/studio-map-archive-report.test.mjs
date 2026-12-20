import test from 'node:test'
import assert from 'node:assert/strict'
import {readMapArchiveReport} from '../src/lib/goldsrc-assets/map-archive-report.ts'

test('skip report accepts older decoder counts and keeps safe normalized paths',()=>{
  assert.deepEqual(readMapArchiveReport(3,undefined),{skipped:3,skippedEntries:[]})
  const skippedEntries=[
    {path:'maps',reason:'directory'},
    {path:'sound/ambience',reason:'directory'},
    {path:'\u041a\u0430\u0440\u0442\u0430/Read me.txt',reason:'unsupported-type'},
    {path:'bad.bsp',reason:'non-regular'},
  ]
  assert.deepEqual(readMapArchiveReport(4,skippedEntries),{skipped:4,skippedEntries})
})

test('skip report rejects unsafe paths, unknown reasons or unbounded detail',()=>{
  for(const path of ['../foo.txt','/foo.txt','./foo.txt','a//foo.txt','a\\foo.txt','a/ foo.txt','a%2f.txt','a\u202e.txt','a\u0000.txt','a\uD800.txt','a/.','é'.repeat(400)]) {
    assert.throws(()=>readMapArchiveReport(1,[{path,reason:'directory'}]))
  }
  assert.throws(()=>readMapArchiveReport(1,[{path:'maps',reason:'new-type'}]))
  assert.throws(()=>readMapArchiveReport(0,[{path:'maps',reason:'directory'}]))
  assert.throws(()=>readMapArchiveReport(8193,[]))
  assert.throws(()=>readMapArchiveReport(256,Array(256).fill({path:'x'.repeat(301),reason:'unsupported-type'})))
})
