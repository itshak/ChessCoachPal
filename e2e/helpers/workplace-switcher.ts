import {expect,type Page} from "@playwright/test";
export async function switchWorkplace(page:Page,id:string){
 const trigger=page.locator("#global-workplace-switch");
 await trigger.click();
 await page.locator('[data-workplace-option="'+id+'"]').click();
 await expect(trigger).toHaveAttribute("data-selected-workplace",id);
 await expect(trigger).toBeEnabled();
}
