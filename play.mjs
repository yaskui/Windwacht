import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {pack,restore,slots} from './saves.mjs'

const env=process.env
const game=env.GAME_ROOT||process.cwd()
const coop=path.join(game,'Co-op'), extracted=path.join(game,'extracted')
const exe=path.join(coop,'savagewind.exe'), library=path.join(extracted,'swgame.dll')
const overlay=path.join(coop,'local','overlay')
const root=fileURLToPath(new URL('private/',import.meta.url))
const base=new URL(env.WORLD_URL||'http://127.0.0.1:18760')
if(base.protocol!=='https:'&&base.hostname!=='127.0.0.1')throw Error('HTTPS erforderlich')
const localKey=path.join(root,'world','access.txt')
let token=env.WORLD_TOKEN
const ini=fs.readFileSync(path.join(coop,'play','savagewind.ini'),'utf8')
 .replace(/^(coop_share_(?:prog|upgrades|inv|rupees)|coop_shared_story)\s*=.*$/gm,'$1 = 1')
 .replace(/^(coop_connection|coop_upnp)\s*=.*$/gm,'$1 = 0')
for(const p of [exe,library,path.join(overlay,'coop_overlay_version.txt')])fs.accessSync(p)
if(fs.readFileSync(path.join(coop,'gamelib.id'),'utf8').trim()!==fs.readFileSync(library+'.id','utf8').trim())throw Error('Co-op aktualisieren')
let session, timer, last, busy, lost=false, stamp, closed=false
async function api(action,body){
 const headers={authorization:'Bearer '+token}
 if(session?.id)headers['x-lease']=session.id
 if(body)headers['if-match']=String(session.revision)
 const res=await fetch(new URL('/world/'+action,base),{method:action==='save'&&!body?'GET':'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(15000)})
 if(!res.ok){
   if(res.status===409)lost=true
   throw Error('Weltserver '+res.status+' – lokaler Stand bleibt erhalten')
 }
 return action==='save'&&!body?Buffer.from(await res.arrayBuffer()):res.json()
}
async function connect(){
 const start=Date.now()
 let message='',lastPrint=0
 while(Date.now()-start<310000){
   let state
   try{
     const res=await fetch(new URL('/api/status',base),{signal:AbortSignal.timeout(4000),redirect:'error'})
     if(res.ok)state=await res.json()
   }catch{}
   if(state?.world&&state.dedicated&&state.host){
     if(!token&&base.hostname==='127.0.0.1'&&fs.existsSync(localKey))token=fs.readFileSync(localKey,'utf8').trim()
     if(!token)throw Error('Zugang fehlt. WORLD_TOKEN in client.env prüfen.')
     try{
       session=await api('enter')
       return state
     }catch(e){
       if(e.message.startsWith('Weltserver 425 '))state.initializing=true
       else if(!e.message.startsWith('Weltserver 503 '))throw e
     }
   }
   const next=state?.initializing?'Der erste Spieler muss die neue Welt zuerst speichern.':
     state?.engine?'Die Spielwelt lädt. Der Beitritt startet automatisch.':
     state?'Warte auf den Netzwerkserver.':'Warte auf '+base.origin+'. Läuft der Server?'
   if(next!==message||Date.now()-lastPrint>=15000){
     lastPrint=Date.now()
     message=next
     console.log(next,'('+Math.floor((lastPrint-start)/1000)+' s, Abbruch mit Strg+C)')
   }
   await delay(2000)
 }
 throw Error('Nach fünf Minuten ist keine Welt bereit. Bitte die Serverkonsole und game.log prüfen.')
}
fs.mkdirSync(root,{recursive:true})
const dir=fs.mkdtempSync(path.join(root,'run-'))
const save=path.join(dir,'save')
const settings=path.join(dir,'savagewind.ini')
fs.writeFileSync(settings,ini)
const signature=b=>JSON.stringify(slots(b))
function changes(){
 return fs.readdirSync(save,{recursive:true}).filter(n=>n.endsWith('game_data.sav')).sort()
   .map(n=>n+':'+fs.statSync(path.join(save,n)).mtimeMs).join('|')
}
async function sync(){
 if(lost)return
 const current=changes()
 if(stamp===current)return
 const bytes=pack(save)
 const next=signature(bytes)
 if(last===next)return
 await delay(1200)
 if(!bytes.equals(pack(save)))throw Error('Speicherung läuft, nächster Versuch folgt')
 const result=await api('save',bytes)
 last=next
 stamp=current
 session.revision=result.revision
 console.log('Welt gesichert, Version',session.revision)
}
try{
 const status=await connect()
 console.log('Du verbindest dich mit dem Dedicated Server.',dir)
 let checking=false
 async function heartbeat(){
   if(lost||checking||closed)return
   checking=true
   try{
     if(session.id)await api('pulse')
     else if(stamp!==undefined){
       const claim=await api('claim')
       if(claim.id){
         if(closed||claim.code!==session.code){
           session=claim
           await api('leave')
           lost=true
           console.warn('Sitzung beendet. Bitte neu verbinden.')
           return
         }
         // Only a new save made after promotion may replace the previous writer's checkpoint.
         session=claim
         stamp=changes()
         last=signature(pack(save))
         console.log('Speicherrecht übernommen. Bitte jetzt manuell speichern.')
       }
     }
   }catch(e){console.warn(e.message)}
   finally{checking=false}
 }
 if(!session.engine)timer=setInterval(heartbeat,5000)
 const bytes=session.revision?await api('save'):null
 if(bytes){
   restore(save,bytes)
   last=signature(pack(save))
 }else{
   if(!session.id)throw Error('Auf den ersten Spielstand warten')
   fs.mkdirSync(save)
   console.log('Leere Welt. Bitte Neues Spiel wählen und den ersten Spielstand abwarten.')
 }
 stamp=changes()
 const options={...env,PATH:game+';'+env.PATH,SWMM_MODS:'0',SAVAGEWIND_DATA_ROOT:dir,
 SAVAGEWIND_SAVE_DIR:save,SAVAGEWIND_DEFAULT_SAVE_DIR:save,SAVAGEWIND_SETTINGS:settings,
 SAVAGEWIND_GAME_LIB:library,SAVAGEWIND_DLL_DIR:game,SAVAGEWIND_NO_LAUNCHER:'1',
 SAVAGEWIND_ROMFS_OVERLAY:overlay,SAVAGEWIND_COOP_CODE:session.code,SAVAGEWIND_COOP_NAME:env.PLAYER_NAME||env.USERNAME||'Gast',
 SAVAGEWIND_COOP_STEAM:'0',SAVAGEWIND_COOP_UPNP:'0',SAVAGEWIND_COOP_HOSTSAVE:'0',
 SAVAGEWIND_COOP_PORT:'',SAVAGEWIND_COOP_PEER:env.WIND_PEER||status.address,
 SAVAGEWIND_COOP_BIND:'',SAVAGEWIND_COOP_MENUSTOP:'0'}
 delete options.WORLD_TOKEN
 delete options.RELAY_KEY
 if(process.argv.includes('--check')){
   console.log('Startkonfiguration und Save geprüft',bytes?slots(bytes).length:0,'Slots')
   await delay(2500)
 }else{
   const smoke=process.argv.includes('--smoke')
   if(smoke)Object.assign(options,{SAVAGEWIND_EXIT_AT:'240',SAVAGEWIND_HIDDEN:'1',SAVAGEWIND_NO_AUDIO:'1',SAVAGEWIND_WINDOW:'640x360'})
   if(smoke&&process.argv.includes('--load'))Object.assign(options,{SAVAGEWIND_EXIT_AT:'3600',SAVAGEWIND_INPUT:'900:A:8,1400:A:8,1900:A:8'})
   const log=fs.openSync(path.join(dir,'game.log'),'w')
   const child=spawn(exe,[extracted,'--play'],{cwd:dir,env:options,stdio:['ignore',log,log]})
   fs.closeSync(log)
   if(session.id)console.log('Du hast das Speicherrecht. Vor dem Verlassen manuell speichern.')
   const poll=!smoke&&!session.engine?setInterval(()=>{
     if(session.id&&!busy&&!lost)busy=sync().catch(e=>console.warn(e.message)).finally(()=>busy=null)
   },12000):null
   try{
     const [code]=await once(child,'exit')
     if(code!==0)throw Error('Spiel beendet mit Fehler '+code+' – siehe '+dir)
   }finally{closed=true;clearInterval(poll)}
   if(session.id&&!smoke){await busy;await sync()}
 }
}finally{
 clearInterval(timer)
 closed=true
 if(session?.id&&!lost)await api('leave').catch(e=>console.warn(e.message))
}
