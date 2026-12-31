import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync,renameSync,existsSync,chmodSync,statSync} from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import {worldService} from './world.mjs'

const env=process.env
const ip=env.BIND_IP||(process.argv[2]==='panel'?'0.0.0.0':'127.0.0.1')
const port=Number(env.SERVER_PORT)
const code=randomBytes(16).toString('hex')
const world=worldService(env.WORLD_DIR,env.WORLD_TOKEN,null,30000,code)
const page=readFileSync(new URL('index.html',import.meta.url))
const name=process.platform==='win32'?'windnet.exe':process.arch==='arm64'?'windnet-arm64':'windnet-x64'
const executable=fileURLToPath(new URL(name,import.meta.url))
if(process.platform==='linux'&&!(statSync(executable).mode&0o100))chmodSync(executable,0o750)
const meta=path.join(env.WORLD_DIR,'progress.json')
const state=existsSync(meta)?JSON.parse(readFileSync(meta,'utf8')):{hour:-1,bits:'0'.repeat(287)}
if(!/^[01]{287}$/.test(state.bits)||!Number.isFinite(state.hour))throw Error('Ungültiger Weltstatus')
let active=0,dirty=false
function persist(){
 if(!dirty)return
 writeFileSync(meta+'.tmp',JSON.stringify(state),{flush:true})
 renameSync(meta+'.tmp',meta)
 dirty=false
}
setInterval(persist,5000).unref()
let packets=0,players=0,last=0
const web=http.createServer((req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'")
 if(req.url.startsWith('/world/')){
   world.handle(req,res).catch(()=>res.destroy())
   return
 }
 if(req.url==='/api/status'){
   res.setHeader('Content-Type','application/json')
   return res.end(JSON.stringify({dedicated:true,headless:true,hour:state.hour,active,shrines:state.bits.slice(0,136).split('1').length-1,towers:state.bits.slice(272).split('1').length-1,world:world.status(),address:(env.PUBLIC_HOST||'127.0.0.1')+':'+port,
     host:Date.now()-last<4000,players,packets,uptime:Math.floor(process.uptime())}))
 }
 if(req.url!=='/'){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type','text/html; charset=utf-8')
 res.end(page)
})
const child=spawn(executable,[],{windowsHide:true,stdio:['ignore','pipe','pipe'],
 env:{SystemRoot:env.SystemRoot||'',WIND_UNLOCKS:state.bits,WIND_HOUR:String(state.hour),SAVAGEWIND_COOP_CODE:code,SAVAGEWIND_COOP_PORT:String(port),
 SAVAGEWIND_COOP_NAME:'Windwacht',SAVAGEWIND_COOP_BIND:ip,SAVAGEWIND_COOP_MULTIWORLD:'1'}})
child.stderr.pipe(process.stderr,{end:false})
process.on('exit',()=>{child.kill();persist()})
child.on('exit',c=>process.exit(c??1))
createInterface({input:child.stdout}).on('line',line=>{
 if(line.startsWith('CLOCK ')){
   const [,h,n]=line.split(' ').map(Number)
   if(Number.isFinite(h)&&h!==state.hour){state.hour=h;dirty=true}
   active=n
 }
 if(line.startsWith('UNLOCK ')){
   const i=Number(line.split(' ')[1])
   if(Number.isInteger(i)&&i>=0&&i<287){
     state.bits=state.bits.slice(0,i)+'1'+state.bits.slice(i+1)
     dirty=true
   }
 }
 if(line==='READY')web.listen(Number(env.WEB_PORT),ip,()=>console.log('Windwacht ready',ip,port,env.WEB_PORT))
 if(line.startsWith('STATE ')){
   const [,id,mask,tx,rx]=line.split(' ').map(Number)
   if(id!==0)return
   players=(mask&254).toString(2).replaceAll('0','').length
   packets=tx+rx
   last=Date.now()
 }
})
process.on('SIGINT',()=>process.exit())
process.on('SIGTERM',()=>process.exit())
process.stdin.on('data',d=>{if(d.toString().trim()==='stop')process.exit()})
