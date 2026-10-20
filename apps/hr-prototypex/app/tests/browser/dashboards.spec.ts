import {test,expect} from '@playwright/test';

test('Role dashboards expose measures, filtered records and the selected corrective action',async({page})=>{
 await page.clock.install({time:new Date('2026-10-15T12:00:00Z')});
 await page.goto('./');await page.getByRole('button',{name:/HR Administrator/}).click();
 await expect(page.getByRole('region',{name:'HR Administrator success factors'})).toBeVisible();
 await expect(page.locator('.factor-panel')).toHaveCount(3);
 await expect(page.locator('main, .welcome').getByRole('heading',{name:'Recognizable employee records'})).toBeVisible();
 await page.locator('.factor-panel').first().getByRole('link',{name:/View attention list/}).click();
 await expect(page.locator('main, .welcome').getByRole('heading',{name:'No records need attention'})).toBeVisible();
 await page.locator('main, nav, .welcome').getByRole('link',{name:'Clear filter'}).click();await expect(page.locator('.records-table')).toBeVisible();
 await page.getByLabel('Demo role').selectOption('peopleManager');
 await expect(page.getByRole('region',{name:'People Manager success factors'})).toBeVisible();
 await expect(page.locator('main, .welcome').getByRole('heading',{name:'Recognizable employee records'})).toHaveCount(0);
 await page.screenshot({path:'../evidence/tests/screenshots/dashboard-manager.png',fullPage:true});
 await page.locator('.factor-panel').first().getByRole('link',{name:/View attention list/}).click();
 const row=page.locator('.attention-list li').first();
 const action=row.getByRole('link',{name:'Record a discussion'});
 const employee=new URL(await action.getAttribute('href')||'',page.url()).searchParams.get('employee')!;
 await action.click();await expect(page.getByLabel('Employee',{exact:true})).toHaveValue(employee);
 await page.goto('./employees?factor=employee-contact');
 await expect(page.locator('main, .welcome').getByRole('heading',{name:'This dashboard filter is unavailable for your role.'})).toBeVisible();
 await page.getByLabel('Demo role').selectOption('projectCoordinator');
 await expect(page.getByRole('region',{name:'Project Coordinator success factors'})).toBeVisible();
 await expect(page.locator('main, .welcome').getByRole('heading',{name:'Support current delivery'})).toBeVisible();
 await expect(page.locator('main, .welcome').getByRole('heading',{name:'Regular performance conversations'})).toHaveCount(0);
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'../evidence/tests/screenshots/dashboard-mobile.png',fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test('Dashboard loading errors never masquerade as empty or successful measures and retry recovers',async({page})=>{
 await page.goto('./');
 const employeeRead = /\/(?:records|api)\/Employee(?:\?.*)?$/;
 await page.route(employeeRead,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'Dashboard data unavailable'})}));
 await page.getByRole('button',{name:/HR Administrator/}).click();
 await expect(page.getByText('Dashboard data unavailable',{exact:true})).toBeVisible();
 await expect(page.locator('.factor-panel')).toHaveCount(0);
 await page.unroute(employeeRead);await page.getByRole('button',{name:'Retry loading'}).click();
 await expect(page.locator('.factor-panel')).toHaveCount(3);
});
