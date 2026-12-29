/** Non-persistent visual fallback. Custom image support awaits reviewed schema successor. */
export function StudentInitials({name,large=false}:{name:string;large?:boolean}){
 const initials=name.trim().split(/\s+/u).slice(0,2).map(part=>Array.from(part)[0]??"").join("").toLocaleUpperCase()||"?";
 const shade=Array.from(name).reduce((n,c)=>(n*31+c.codePointAt(0)!)>>>0,0)%4;
 return <span aria-hidden="true" data-shade={shade} className={"ccp-student-initials"+(large?" ccp-student-initials-large":"")}>{initials}</span>;
}
