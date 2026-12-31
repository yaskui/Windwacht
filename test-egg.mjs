import {readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve, join} from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'

const egg = JSON.parse(readFileSync(new URL('./egg-windwacht.json',import.meta.url)))
const cwd = mkdtempSync(join(tmpdir(),'windwacht-test-'))
const env = {...process.env,...Object.fromEntries(egg.variables.map(v=>[v.env_variable,v.default_value])),
  FIXTURE:resolve(process.argv[2] || '../Windwacht-Linux.zip').replaceAll('\\','/')}
const shell = `
apk() { :; }
curl() {
  while [ "$1" != -o ]; do shift; done
  [ "$3" = "https://github.com/example/Windwacht/releases/download/v0.1.0/Windwacht-Linux.zip" ] || exit 2
  cp "$FIXTURE" "$2"
}
` + egg.scripts.installation.script.replace('cd /mnt/server','cd .')
function run(options,ok) {
  const result=spawnSync('sh',['-c',shell],{cwd,env:{...env,...options},encoding:'utf8'})
  if(result.error) throw result.error
  assert.equal(result.status===0,ok,result.stderr+result.stdout)
}
try {
  mkdirSync(join(cwd,'private/world'),{recursive:true})
  const save=join(cwd,'private/world/test')
  writeFileSync(save,'original')
  run({},true)
  run({GITHUB_URL:'https://github.com.example/test/project'},false)
  const GITHUB_URL='https://github.com/example/Windwacht.git'
  run({GITHUB_URL,PACKAGE_SHA256:'0'.repeat(64)},false)
  assert.deepEqual(readdirSync(cwd),['private'])
  run({GITHUB_URL},true)
  run({GITHUB_URL},true)
  for(const name of ['server.mjs','dedicated.mjs','world.mjs','saves.mjs','index.html'])
    assert.deepEqual(readFileSync(join(cwd,name)),readFileSync(new URL(name,import.meta.url)))
  for(const arch of ['arm64','x64']) assert.equal(readFileSync(join(cwd,'windnet-'+arch)).toString('ascii',1,4),'ELF')
  assert.equal(readFileSync(save,'utf8'),'original')
  console.log('Egg OK')
} finally {
  rmSync(cwd,{recursive:true,force:true})
}
