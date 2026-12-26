/** Policy shared by the route warming hook and performance regression. */
export const NAVIGATION_CACHE_SECONDS=30;
export const CORE_WORKSPACES=["/dashboard","/schedule","/students","/learning","/coaching","/settings"] as const;
export const WORKSPACE_ROUTES=[...CORE_WORKSPACES,"/contacts","/events","/reports","/billing","/account","/ai-connections","/help","/coaching?capture=1"] as const;
export function canWarmWorkspace(href:string){
 return (WORKSPACE_ROUTES as readonly string[]).includes(href);
}
export function shouldSpeculate(connection?:{saveData?:boolean;effectiveType?:string}){
 return !connection?.saveData&&!["slow-2g","2g"].includes(connection?.effectiveType??"");
}

export const HYDRATION_FRESH_MS=5000;
export function isFreshHydration(loadedAt:number|undefined,now=Date.now()){
 return loadedAt!==undefined&&now>=loadedAt&&now-loadedAt<HYDRATION_FRESH_MS;
}
