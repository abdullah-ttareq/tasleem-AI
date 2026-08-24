import { chromium } from 'playwright'
const BASE='http://localhost:3500'
const b=await chromium.launch({headless:true})
const p=await (await b.newContext({locale:'ar'})).newPage()
p.on('response',r=>{if(r.request().method()==='POST')console.log('  [POST]',r.url().replace(BASE,''),'->',r.status(),r.headers()['location']||'')})
await p.goto(BASE+'/ar/login',{waitUntil:'domcontentloaded'})
await p.fill('#email','majed.tasleem.demo@outlook.com'); await p.fill('#password','Tasleem-Demo-2026!')
await p.click('form:has(#email) button[type=submit]')
await p.waitForURL(u=>!u.pathname.endsWith('/login'),{timeout:30000})
await p.goto(BASE+'/ar/workspace/projects/new',{waitUntil:'domcontentloaded'})

const submits = await p.locator('button[type=submit]').count()
const firstText = (await p.locator('button[type=submit]').first().textContent())?.trim()
console.log('submit buttons on page:', submits, '| first one says:', JSON.stringify(firstText))

await p.fill('#project-name','مشروع اختبار')
console.log('--- clicking the button INSIDE the project form ---')
await p.click('form:has(#project-name) button[type=submit]')
await p.waitForTimeout(6000)
console.log('final url:', p.url())
await b.close()
