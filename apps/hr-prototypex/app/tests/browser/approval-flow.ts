import {expect,type Page} from '@playwright/test';
export async function approveAssignment(page:Page,employeeId:string,managerId:string,contactId:string,projectId:string,responsibility='Delivery lead'){
 await page.goto('./assign-employee-to-project');
 await page.getByText('New assignment request',{exact:true}).click();
 await page.getByLabel('Project',{exact:true}).selectOption(projectId);
 await page.getByLabel('Employee',{exact:true}).selectOption(employeeId);
 await page.getByLabel('Employee manager',{exact:true}).selectOption(managerId);
 await page.getByLabel('Client approver',{exact:true}).selectOption(contactId);
 for(const [label,value]of [['Responsibility',responsibility],['Proposed start date','2026-09-01'],['End date','2026-10-31'],['Allocation (%)','60'],['Proposed rate','125'],['Currency','CAD']])await page.getByLabel(label,{exact:true}).fill(value);
 await page.getByRole('button',{name:'Submit for approval',exact:true}).click();
 const panel=page.getByRole('region',{name:'Selected assignment request'});
 await expect(panel.getByText('Internal approval',{exact:true}).first()).toBeVisible();
 for(const [role,id]of [['peopleManager',managerId],['employee',employeeId],['clientApprover',contactId]]){
  await page.getByLabel('Demo role').selectOption(role);
  if(role==='peopleManager')await page.locator('main, nav, .welcome').getByRole('link',{name:'Assignment requests',exact:true}).click();
  await page.getByLabel('Acting as (local demo)').selectOption(id);
  const status = role==='clientApprover'?'Client approval':'Internal approval';
  await page.getByRole('listitem').filter({hasText:responsibility}).filter({hasText:status}).getByRole('button').click();
  if(role==='clientApprover'){await page.locator('label[for="request-agree"]').click();await expect(page.getByLabel(/I agree to 125/)).toBeChecked();}
  await page.getByLabel('Decision comments').fill('Reviewed and agreed.');
  await page.getByRole('button',{name:'Approve request',exact:true}).click();
  await expect(panel.getByText(role==='peopleManager'?'Internal approval':role==='employee'?'Client approval':'Confirmed',{exact:true}).first()).toBeVisible();
 }
 await expect(panel.getByRole('heading',{name:'History',exact:true})).toBeVisible();
 await expect(panel.locator('ol li')).toHaveCount(4);
 await page.screenshot({path:'../evidence/tests/screenshots/assignment-approval.png',fullPage:true});
 await page.getByLabel('Demo role').selectOption('projectCoordinator');
 await page.goto('./projects/'+projectId);
 await expect(page.getByRole('cell',{name:responsibility,exact:true})).toBeVisible();
}
