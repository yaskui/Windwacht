import fs from 'node:fs'
import path from 'node:path'
import {gzipSync,gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
const valid=/^(coop_hostsave\.txt|save_[0-9]\/(option\.sav|tracker\/trackblock\d{2}\.sav|\d{1,2}\/(game_data\.sav|caption\.(jpg|sav))))$/
export const digest=b=>createHash('sha256').update(b).digest('hex')
export function unpack(bytes){
 const files=JSON.parse(gunzipSync(bytes,{maxOutputLength:48*1024*1024}))
 if(!Array.isArray(files)||files.length>500)throw Error('Ungültiges Archiv')
 const names=new Set()
 let games=0
 for(const [name,time,data] of files){
   if(typeof name!=='string'||!valid.test(name)||names.has(name)||!Number.isFinite(time)||time<0||time>Date.now()+86400000||typeof data!=='string'||!data.length||Buffer.from(data,'base64').toString('base64')!==data)throw Error('Ungültige Datei')
   names.add(name)
   if(name.endsWith('game_data.sav')){
     if(data.length<100000)throw Error('Unvollständiger Spielstand')
     games++
   }
 }
 if(!games)throw Error('Kein Spielstand')
 for(const name of names)if(name.endsWith('game_data.sav')&&!names.has(name.replace('game_data.sav','caption.sav')))throw Error('Fehlende Slotdaten')
 return files
}
export function pack(dir){
 const files=[]
 function walk(prefix){
   for(const entry of fs.readdirSync(path.join(dir,prefix),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
     const name=prefix+entry.name
     if(entry.isSymbolicLink())throw Error('Link im Speicherordner')
     if(entry.isDirectory()){walk(name+'/');continue}
     if(!valid.test(name))throw Error('Unbekannte Datei im Save: '+name)
     const file=path.join(dir,name)
     const stat=fs.statSync(file)
     const data=fs.readFileSync(file)
     if(data.length!==stat.size||fs.statSync(file).mtimeMs!==stat.mtimeMs)throw Error('Speichervorgang läuft')
     files.push([name,Math.round(stat.mtimeMs),data.toString('base64')])
   }
 }
 walk('')
 const bytes=gzipSync(JSON.stringify(files),{level:2})
 unpack(bytes)
 return bytes
}
export function restore(dir,bytes){
 const files=unpack(bytes)
 fs.mkdirSync(dir)
 for(const [name,time,data] of files){
   const file=path.join(dir,name)
   fs.mkdirSync(path.dirname(file),{recursive:true})
   fs.writeFileSync(file,Buffer.from(data,'base64'),{flag:'wx'})
   fs.utimesSync(file,time/1000,time/1000)
 }
}
export function slots(bytes){
 return unpack(bytes).filter(([n])=>n.endsWith('/game_data.sav')).map(([n,t,d])=>[n,t,digest(d)])
}
