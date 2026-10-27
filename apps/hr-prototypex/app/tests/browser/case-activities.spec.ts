import {test,expect} from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
// @ts-ignore Node fixture shared with the direct HTTP regression.
import {fixture,uid} from '../helpers/cases.mjs';
let f:any,server:http.Server,url:string;
test.beforeAll(async()=>{
 f=await fixture();
 const dist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../frontend/dist');
 const types:Record<string,string>={'.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.html':'text/html'};
 server=http.createServer((req,res)=>{
  const pathname=new URL(req.url!,'http://localhost').pathname;
  // One origin, as on the runtime's one port: its paths go to the fixture's runtime, the rest are the built pages.
  if(!pathname.startsWith('/hrproto/')){
   const chunks:Buffer[]=[];req.on('data',c=>chunks.push(c));req.on('end',async()=>{
    const headers:Record<string,string>={};for(const [k,v] of Object.entries(req.headers))if(typeof v==='string'&&!['host','connection','content-length'].includes(k))headers[k]=v;
    const r=await fetch(f.url+req.url,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined});
    res.statusCode=r.status;const type=r.headers.get('content-type');if(type)res.setHeader('content-type',type);res.end(Buffer.from(await r.arrayBuffer()));
   });return;
  }
  const file=path.resolve(dist,pathname.replace(/^\/hrproto\//,''));
  const target=file.startsWith(dist+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?file:path.join(dist,'index.html');
  res.setHeader('content-type',types[path.extname(target)]||'application/octet-stream');res.end(fs.readFileSync(target));
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+(server.address() as any).port+'/hrproto/';
});
test.afterAll(async()=>{if(server)await new Promise<void>(resolve=>server.close(()=>resolve()));if(f)await f.close();});
test('Shared case work: create, link, edit, assign employee/contact, reclassify, comment, complete and filter',async({page})=>{
 await page.goto(url);await page.getByRole('button',{name:/HR Administrator/}).click();
 await page.locator('main, nav, .welcome').getByRole('link',{name:'Employees',exact:true}).first().click();await page.locator('main, nav, .welcome').getByRole('link',{name:'Open Maya Chen',exact:true}).click();
 await page.locator('main, nav, .welcome').getByRole('link',{name:/View cases/}).click();await page.getByLabel('Case title',{exact:true}).fill('Plan a mentoring session');await page.getByRole('button',{name:'Create case',exact:true}).click();
 await expect(page.locator('main, .welcome').getByRole('heading',{name:'Plan a mentoring session',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Link record',exact:true}).click();await expect(page.getByRole('list').getByText('Maya Chen',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Edit case',exact:true}).click();await page.getByLabel('Case description (optional)').fill('Arrange a useful follow-up to the review.');await page.getByRole('button',{name:'Save case',exact:true}).click();
 await page.getByRole('button',{name:'Add task',exact:true}).click();await page.getByLabel('Task title',{exact:true}).fill('Arrange mentoring');await page.getByLabel('Responsible',{exact:true}).selectOption('Employee:'+uid(1));await page.getByRole('button',{name:'Save task',exact:true}).click();
 let card=page.getByRole('article',{name:'Task: Arrange mentoring',exact:true});await expect(card.getByText('Maya Chen',{exact:true})).toBeVisible();await expect(card.getByText('Not completed',{exact:true})).toBeVisible();
 await card.getByLabel('Add comment',{exact:true}).fill('Please arrange a session next week.');await card.getByRole('button',{name:'Add comment',exact:true}).click();await expect(card.getByText('HR Administrator (demo)',{exact:true})).toBeVisible();
 await page.getByLabel('Demo role').selectOption('peopleManager');await page.locator('main, nav, .welcome').getByRole('link',{name:'Cases',exact:true}).click();await page.locator('main, nav, .welcome').getByRole('link',{name:'Plan a mentoring session',exact:true}).click();
 card=page.getByRole('article',{name:'Task: Arrange mentoring',exact:true});await card.getByRole('button',{name:'Edit / Assign task',exact:true}).click();await page.getByLabel('Responsible',{exact:true}).selectOption('ClientContact:'+uid(51));await page.getByLabel('Task type',{exact:true}).selectOption('Follow-up');await page.getByRole('button',{name:'Save task',exact:true}).click();await expect(card.getByText('Jamie Client · Sponsor',{exact:true})).toBeVisible();await expect(card.getByText('Follow-up',{exact:true})).toBeVisible();
 // single-responsible: the employee's assignment was ended, and kept.
 const assignments=(await f.api('Assignment')).data;expect(assignments.filter((a:any)=>a.active).map((a:any)=>a.assignee.entity)).toEqual(['ClientContact']);expect(assignments.length).toBe(2);
 await page.getByLabel('Demo role').selectOption('projectCoordinator');await page.locator('main, nav, .welcome').getByRole('link',{name:'Cases',exact:true}).click();await page.locator('main, nav, .welcome').getByRole('link',{name:'Plan a mentoring session',exact:true}).click();
 await page.getByLabel('Record type',{exact:true}).selectOption('ProjectAssignment');await page.getByLabel('Related record',{exact:true}).selectOption(uid(41));await page.getByRole('button',{name:'Link record',exact:true}).click();await expect(page.locator('main, nav, .welcome').getByRole('link',{name:'Experience design · 2026-07-01',exact:true})).toBeVisible();
 card=page.getByRole('article',{name:'Task: Arrange mentoring',exact:true});await card.getByRole('button',{name:'Complete task',exact:true}).click();await expect(card.getByText('completed',{exact:true})).toBeVisible();await expect(card.getByText('Not completed',{exact:true})).toHaveCount(0);
 await page.getByLabel('Filter by status').selectOption('open');await expect(card).toHaveCount(0);await page.getByLabel('Filter by status').selectOption('completed');await expect(card).toBeVisible();await page.getByLabel('Filter by responsible').selectOption('Employee:'+uid(1));await expect(card).toHaveCount(0);await page.getByLabel('Filter by responsible').selectOption('ClientContact:'+uid(51));await expect(card).toBeVisible();
 await page.reload();await expect(card).toBeVisible();await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'../evidence/tests/screenshots/case-activities-mobile.png',fullPage:true});
 await page.setViewportSize({width:1440,height:1050});await page.screenshot({path:'../evidence/tests/screenshots/case-activities.png',fullPage:true});
});
