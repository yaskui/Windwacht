import fs from 'node:fs'
import path from 'node:path'
import {randomBytes} from 'node:crypto'
import {isIPv4} from 'node:net'
const env=process.env
process.umask(0o077)
const panel=process.argv[2]==='panel'
env.SERVER_PORT||='47001'
env.WEB_PORT||='18760'
for(const k of ['SERVER_PORT','WEB_PORT'])if(!/^\d+$/.test(env[k])||+env[k]<1024||+env[k]>65535)throw Error('Port prüfen: '+k)
if(panel&&!isIPv4(env.PUBLIC_HOST))throw Error('PUBLIC_HOST muss eine IPv4-Adresse sein')
env.WORLD_DIR=path.resolve(env.WORLD_DIR||'private/world')
fs.mkdirSync(env.WORLD_DIR,{recursive:true})
const key=path.join(env.WORLD_DIR,'access.txt')
if(!env.WORLD_TOKEN){
 if(panel)throw Error('WORLD_TOKEN setzen')
 if(!fs.existsSync(key))fs.writeFileSync(key,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})
 env.WORLD_TOKEN=fs.readFileSync(key,'utf8').trim()
}
await import('./dedicated.mjs')
