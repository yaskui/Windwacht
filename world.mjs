import fs from 'node:fs'
import path from 'node:path'
import {randomBytes} from 'node:crypto'
import {slots,digest} from './saves.mjs'
const secret=()=>randomBytes(32).toString('hex')
export function worldService(dir,token,rotate,ttl=45000,room=null,engine=false){
 if(!/^[a-f0-9]{64}$/.test(token))throw Error('WORLD_TOKEN fehlt')
 fs.mkdirSync(dir,{recursive:true})
 const file=n=>path.join(dir,n+'.gz')
 const versions=fs.readdirSync(dir).filter(n=>/^\d+\.gz$/.test(n)).map(n=>parseInt(n)).sort((a,b)=>a-b)
 let revision=versions.at(-1)||0, lease
 const read=()=>revision?fs.readFileSync(file(revision)):null
 if(revision)slots(read())
 function expire(){
   if(lease&&lease.until<=Date.now()){lease=null;if(!room)rotate(secret())}
 }
 setInterval(expire,1000).unref()
 function status(){
   expire()
   return {revision,active:!!lease,saved:revision?fs.statSync(file(revision)).mtimeMs:null}
 }
 async function handle(req,res){
   const reply=(code,data={})=>{
     res.writeHead(code,{'Content-Type':Buffer.isBuffer(data)?'application/octet-stream':'application/json'})
     res.end(Buffer.isBuffer(data)?data:JSON.stringify(data))
   }
   if(req.headers.authorization!=='Bearer '+token)return reply(401)
   expire()
   if(req.method==='GET'&&req.url==='/world/save')return revision?reply(200,read()):reply(204)
   if(req.method!=='POST')return reply(405)
   if(engine){
     if(req.url==='/world/enter')return reply(200,{code:room,revision,engine:true})
     return reply(403)
   }
   if(req.url==='/world/enter'||(room&&req.url==='/world/claim')){
     if(!lease){
       lease={id:secret(),key:room?undefined:secret(),code:room||randomBytes(8).toString('hex'),until:Date.now()+ttl}
       if(!room)rotate(lease.key)
       return reply(200,{...lease,revision})
     }
     if(!revision)return reply(425)
     return reply(200,{code:lease.code,revision})
   }
   const owns=()=>lease&&lease.until>Date.now()&&req.headers['x-lease']===lease.id
   if(!owns())return reply(409)
   if(req.url==='/world/pulse'){
     lease.until=Date.now()+ttl
     return reply(200,{revision})
   }
   if(req.url==='/world/leave'){
     lease.until=0;expire();return reply(200)
   }
   if(req.url!=='/world/save')return reply(404)
   try{
     let size=0
     const chunks=[]
     for await(const b of req){
       if((size+=b.length)>32*1024*1024)return reply(413)
       chunks.push(b)
     }
     const bytes=Buffer.concat(chunks)
     if(!owns()||req.headers['if-match']!==String(revision))return reply(409)
     commit(bytes)
     reply(200,{revision})
   }catch(e){console.warn(e.message);reply(422)}
 }
 function commit(bytes){
     const after=slots(bytes)
     const before=read()
     if(before&&slots(before).some(([n])=>!after.some(([m])=>m===n)))throw Error('Fehlender Speicherplatz')
     if(!before||digest(bytes)!==digest(before)){
       const temp=path.join(dir,secret()+'.tmp')
       fs.writeFileSync(temp,bytes,{flag:'wx',flush:true})
       fs.renameSync(temp,file(revision+1))
       versions.push(++revision)
       if(versions.length>20){
         const old=versions.splice(1,1)[0]
         try{fs.unlinkSync(file(old))}catch{console.warn('Alte Sicherung beibehalten')}
       }
     }
 }
 return {status,handle,read,commit}
}
