import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
const exe=fileURLToPath(new URL(process.platform==='win32'?'windnet.exe':process.arch==='arm64'?'windnet-arm64':'windnet-x64',import.meta.url))
const code=randomBytes(16).toString('hex')
const all=[]
function run(name){
 const host=name==='server'
 const proc=spawn(exe,host?[]:['--probe'],{windowsHide:true,stdio:['ignore','pipe','inherit'],
 env:{...process.env,WIND_TEST:'1',SAVAGEWIND_COOP_CODE:code,SAVAGEWIND_COOP_NAME:name,SAVAGEWIND_COOP_BIND:'127.0.0.1',
 SAVAGEWIND_COOP_PORT:host?'47951':'',SAVAGEWIND_COOP_PEER:host?'':'127.0.0.1:47951'}})
 all.push(proc)
 createInterface({input:proc.stdout}).on('line',line=>{
   if(line==='READY')proc.ready=true
   if(line==='UNLOCK 272')proc.recorded=true
   if(line==='TEST_UNLOCK')proc.synced=true
   if(line.startsWith('TEST_TIME '))proc.hour=Number(line.split(' ')[1])
   if(line.startsWith('STATE ')){
     const [,id,mask,tx,rx]=line.split(' ').map(Number)
     Object.assign(proc,{id,mask,tx,rx})
   }
 })
 return proc
}
async function wait(condition){
 for(let n=0;n<100;n++){
   if(condition())return
   await delay(100)
 }
 console.log(all.map(p=>[p.id,p.mask,p.tx,p.rx,p.exitCode]))
 throw Error('Zeitlimit')
}
try{
 const server=run('server')
 await wait(()=>server.ready)
 const a=run('A')
 await wait(()=>a.id>0&&server.recorded&&a.hour>8)
 const b=run('B')
 await wait(()=>b.id>0&&(b.mask&(1<<a.id))&&(a.mask&(1<<b.id)))
 const id=b.id,rx=b.rx
 console.log('A und B verbunden',a.id,b.id)
 a.kill()
 await wait(()=>!(server.mask&(1<<a.id))&&b.rx>rx+10)
 await delay(3500)
 const c=run('C')
 await wait(()=>c.id>0&&(c.mask&(1<<b.id))&&(b.mask&(1<<c.id)))
 assert.equal(b.id,id)
 assert.ok(b.rx>rx)
 await wait(()=>c.synced&&c.hour>8)
 console.log('OK: Turm und Weltzeit nach Spielerwechsel',c.hour)
 console.log('OK: B blieb verbunden, C trat bei',b.id,c.id)
 b.kill();c.kill()
 await wait(()=>server.mask===0)
 const d=run('D')
 await wait(()=>d.id>0&&d.rx>2)
 console.log('OK: Einstieg nach leerer Runde')
}finally{for(const p of all)if(!p.killed)p.kill()}
