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
  if(pathname==='/hrproto/config.json'){res.setHeader('content-type','application/json');return res.end(JSON.stringify({source:'runtime',runtime:f.url,project:f.project}));}
  const file=path.resolve(dist,pathname.replace(/^\/hrproto\//,''));
  const target=file.startsWith(dist+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?file:path.join(dist,'index.html');
  res.setHeader('content-type',types[path.extname(target)]||'application/octet-stream');res.end(fs.readFileSync(target));
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+(server.address() as any).port+'/hrproto/';
});
test.afterAll(async()=>{if(server)await new Promise<void>(resolve=>server.close(()=>resolve()));if(f)await f.close();});
test('Shared case work: create, link, edit, assign employee/contact, comment, complete, filter and reject stale edits',async({page})=>{
 await page.goto(url);await page.getByRole('button',{name:/HR Administrator/}).click();
 await page.getByRole('link',{name:'Employees',exact:true}).first().click();await page.getByRole('link',{name:'Open Maya Chen',exact:true}).click();
 await page.getByRole('link',{name:/View case activities/}).click();await page.getByLabel('Case title',{exact:true}).fill('Plan a mentoring session');await page.getByRole('button',{name:'Create case',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Plan a mentoring session',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Link object',exact:true}).click();await expect(page.getByRole('list').getByText('Maya Chen',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Edit case',exact:true}).click();await page.getByLabel('Case description (optional)').fill('Arrange a useful follow-up to the review.');await page.getByRole('button',{name:'Save case',exact:true}).click();
 await page.getByRole('button',{name:'Add activity',exact:true}).click();await page.getByLabel('Activity title',{exact:true}).fill('Arrange mentoring');await page.getByLabel('Assigned to',{exact:true}).selectOption('Employee:'+uid(1));await page.getByRole('button',{name:'Save activity',exact:true}).click();
 let card=page.getByRole('article',{name:'Activity: Arrange mentoring',exact:true});await expect(card.getByText('Maya Chen',{exact:true})).toBeVisible();await expect(card.getByText('Not processed',{exact:true})).toBeVisible();
 await card.getByLabel('Add comment',{exact:true}).fill('Please arrange a session next week.');await card.getByRole('button',{name:'Add comment',exact:true}).click();await expect(card.getByText('HR Administrator (demo)',{exact:true})).toBeVisible();
 await page.getByLabel('Demo role').selectOption('peopleManager');await page.getByRole('link',{name:'Cases',exact:true}).click();await page.getByRole('link',{name:'Plan a mentoring session',exact:true}).click();
 card=page.getByRole('article',{name:'Activity: Arrange mentoring',exact:true});await card.getByRole('button',{name:'Edit / Assign activity',exact:true}).click();await page.getByLabel('Assigned to',{exact:true}).selectOption('ClientContact:'+uid(51));await page.getByLabel('Activity type (optional)').fill('Follow-up');await page.getByRole('button',{name:'Save activity',exact:true}).click();await expect(card.getByText('Jamie Client · Sponsor',{exact:true})).toBeVisible();
 // Another writer changes the activity while this editor retains an older version.
 await card.getByRole('button',{name:'Edit / Assign activity',exact:true}).click();await page.getByLabel('Activity title',{exact:true}).fill('My unsaved title');
 const a=(await f.api('Activity')).data[0];await f.api('Activity','PATCH',{description:'Changed by another colleague',version:a.version},'projectCoordinator',a.id);
 await page.getByRole('button',{name:'Save activity',exact:true}).click();await expect(page.getByText(/changed by someone else/)).toBeVisible();await expect(page.getByLabel('Activity title',{exact:true})).toHaveValue('My unsaved title');await page.getByRole('button',{name:'Cancel activity',exact:true}).click();await page.getByRole('button',{name:'Reload activities',exact:true}).click();await expect(card.getByText('Changed by another colleague',{exact:true})).toBeVisible();
 await page.getByLabel('Demo role').selectOption('projectCoordinator');await page.getByRole('link',{name:'Cases',exact:true}).click();await page.getByRole('link',{name:'Plan a mentoring session',exact:true}).click();
 await page.getByLabel('Object type',{exact:true}).selectOption('ProjectAssignment');await page.getByLabel('Related record',{exact:true}).selectOption(uid(41));await page.getByRole('button',{name:'Link object',exact:true}).click();await expect(page.getByRole('link',{name:'Experience design · 2026-07-01',exact:true})).toBeVisible();
 card=page.getByRole('article',{name:'Activity: Arrange mentoring',exact:true});await card.getByRole('button',{name:'Complete activity',exact:true}).click();await expect(card.getByText('completed',{exact:true})).toBeVisible();await expect(card.getByText('Not processed',{exact:true})).toHaveCount(0);
 await page.getByLabel('Filter by status').selectOption('created');await expect(card).toHaveCount(0);await page.getByLabel('Filter by status').selectOption('completed');await expect(card).toBeVisible();await page.getByLabel('Filter by assignee').selectOption('Employee:'+uid(1));await expect(card).toHaveCount(0);await page.getByLabel('Filter by assignee').selectOption('ClientContact:'+uid(51));await expect(card).toBeVisible();
 await page.reload();await expect(card).toBeVisible();await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'../evidence/tests/screenshots/case-activities-mobile.png',fullPage:true});
 await page.setViewportSize({width:1440,height:1050});await page.screenshot({path:'../evidence/tests/screenshots/case-activities.png',fullPage:true});
});
