import {test,expect,type Page} from '@playwright/test';

// The user guide's screenshots (app/docs/screenshots/<page>.png, one per designed page, taken here so
// they are refreshed on every run), and the online help beside each page
// (method/optional-features/behavior/online-help.md): the guide's section for the page, the design's
// facts for the role.

type Visit={page:string;role:string;title:string;go:(p:Page)=>Promise<void>};
const open=(path:string)=>async(p:Page)=>{await p.goto('.'+path);};
// A detail page: the list's first record.
const first=(path:string)=>async(p:Page)=>{await p.goto('.'+path);await p.getByRole('link',{name:/^Open /}).first().click();};
const firstCase=async(p:Page)=>{
 await p.goto('./cases');
 const link=p.locator('main a[href*="/cases/"]').first();
 if(!await link.count()){await p.getByLabel('Case title').fill('Guide example case');await p.getByRole('button',{name:'Create case'}).click();await p.waitForURL(/\/cases\/[^/]+$/);return;}
 await link.click();
};
const HR='hrAdministrator',PM='peopleManager',PC='projectCoordinator';
const visits:Visit[]=[
 {page:'home',role:HR,title:'Home',go:open('/')},
 {page:'cases',role:HR,title:'Cases',go:open('/cases')},
 {page:'case',role:HR,title:'Case tasks',go:firstCase},
 {page:'employees',role:HR,title:'Employees',go:open('/employees')},
 {page:'employee',role:HR,title:'Employee profile',go:first('/employees')},
 {page:'establish',role:HR,title:'Establish employee record',go:open('/establish-employee-record')},
 {page:'correct',role:HR,title:'Correct employee details',go:open('/correct-employee-details')},
 {page:'reviews',role:PM,title:'Performance reviews',go:open('/performance-reviews')},
 {page:'review',role:PM,title:'Performance review',go:first('/performance-reviews')},
 {page:'discuss',role:PM,title:'Record performance discussion',go:open('/record-performance-discussion')},
 {page:'clients',role:PC,title:'Clients',go:open('/clients')},
 {page:'client',role:PC,title:'Client profile',go:first('/clients')},
 {page:'projects',role:PC,title:'Projects',go:open('/projects')},
 {page:'project',role:PC,title:'Project profile',go:first('/projects')},
 {page:'prepare',role:PC,title:'Prepare client project',go:open('/prepare-client-project')},
 {page:'assign',role:PC,title:'Assign employee to project',go:open('/assign-employee-to-project')},
 {page:'requests',role:PC,title:'Assignment requests',go:open('/requests')},
];
const NAMES:Record<string,RegExp>={[HR]:/HR Administrator/,[PM]:/People Manager/,[PC]:/Project Coordinator/};

async function as(p:Page,role:string){
 await p.goto('./');
 const card=p.getByRole('button',{name:NAMES[role]});
 if(await card.count())await card.first().click();else await p.getByLabel('Demo role').selectOption(role);
 await expect(p.locator('main')).toBeVisible();
}
const help=(p:Page)=>p.locator('aside.mde-help');

test('@feature:online-help/page-section-shown @feature:online-help/follows-the-page Every page has its help beside it, from its section of the user guide',async({page})=>{
 await page.setViewportSize({width:1440,height:1050});
 let role='';
 for(const v of visits){
  if(v.role!==role){await as(page,v.role);role=v.role;}
  await v.go(page);
  const panel=help(page);
  await expect(panel.locator('.mde-help__header h2')).toHaveText(v.title,{ignoreCase:true});
  await expect(panel.locator('.mde-help__guide')).toBeVisible();
  await page.screenshot({path:`docs/screenshots/${v.page}.png`,fullPage:true});
 }
});

test('@feature:online-help/only-what-you-may @feature:online-help/design-facts-match The help shows what this role may do, as the design has it',async({page})=>{
 await as(page,HR);await open('/correct-employee-details')(page);
 await expect(help(page).locator('.mde-help__actions')).toContainText('Change the employee');
 await expect(help(page).locator('.mde-help__fields')).toContainText('Full name');
 // A page the role may not open has no help for it.
 await page.getByLabel('Demo role').selectOption(PM);await open('/correct-employee-details')(page);
 await expect(help(page).locator('.mde-help__none')).toBeVisible();
 await expect(help(page).locator('.mde-help__actions')).toHaveCount(0);
});

test('The help panel can be closed, and stays closed',async({page})=>{
 await as(page,HR);await open('/employees')(page);
 await help(page).getByRole('button',{name:'Hide help'}).click();
 await expect(help(page).locator('.mde-help__body')).toHaveCount(0);
 await page.reload();
 await expect(help(page).getByRole('button',{name:'Help'})).toBeVisible();
 await help(page).getByRole('button',{name:'Help'}).click();
 await expect(help(page).locator('.mde-help__guide')).toBeVisible();
});
