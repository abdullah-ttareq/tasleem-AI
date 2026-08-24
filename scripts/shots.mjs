import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createClient } from '@supabase/supabase-js'
for (const l of readFileSync('.env.local','utf8').split(/\r?\n/)) {
  const t=l.trim(); if(!t||t.startsWith('#')||!t.includes('='))continue
  const i=t.indexOf('='); process.env[t.slice(0,i).trim()]=t.slice(i+1).trim()
}
const BASE='http://localhost:3000'
const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const {data:proj}=await admin.from('projects').select('id').order('created_at',{ascending:false}).limit(1).maybeSingle()

const b=await chromium.launch()
async function shot(ctx,url,file,full=true){
  const p=await ctx.newPage(); await p.setViewportSize({width:1280,height:900})
  await p.goto(BASE+url,{waitUntil:'networkidle'}); await p.waitForTimeout(1200)
  await p.screenshot({path:'docs/screenshots/'+file,fullPage:full}); await p.close()
  console.log('captured',file)
}
const anon=await b.newContext({locale:'ar'})
await shot(anon,'/ar','01-landing-ar.png')
await shot(anon,'/en','02-landing-en.png')

const seller=await b.newContext({locale:'ar'})
const lp=await seller.newPage()
await lp.goto(BASE+'/ar/login',{waitUntil:'domcontentloaded'})
await lp.fill('#email','majed.tasleem.demo@outlook.com'); await lp.fill('#password','Tasleem-Demo-2026!')
await Promise.all([lp.waitForURL(u=>!u.pathname.endsWith('/login'),{timeout:30000}),lp.click('form:has(#email) button[type=submit]')])
await lp.close()
await shot(seller,'/ar/workspace','03-workspace.png')
if(proj) await shot(seller,`/ar/workspace/projects/${proj.id}`,'04-project-scan-results.png')

const client=await b.newContext({locale:'ar'})
const cp=await client.newPage()
await cp.goto(BASE+'/ar/login',{waitUntil:'domcontentloaded'})
await cp.fill('#email','noura.tasleem.demo@outlook.com'); await cp.fill('#password','Tasleem-Demo-2026!')
await Promise.all([cp.waitForURL(u=>!u.pathname.endsWith('/login'),{timeout:30000}),cp.click('form:has(#email) button[type=submit]')])
await cp.close()
if(proj) await shot(client,`/ar/p/${proj.id}/client`,'05-client-portal.png')

const tech=await b.newContext({locale:'ar'})
const tp=await tech.newPage()
await tp.goto(BASE+'/ar/login',{waitUntil:'domcontentloaded'})
await tp.fill('#email','fahad.tasleem.demo@outlook.com'); await tp.fill('#password','Tasleem-Demo-2026!')
await Promise.all([tp.waitForURL(u=>!u.pathname.endsWith('/login'),{timeout:30000}),tp.click('form:has(#email) button[type=submit]')])
await tp.close()
if(proj) await shot(tech,`/ar/p/${proj.id}/tech`,'06-tech-portal.png')
await b.close()
