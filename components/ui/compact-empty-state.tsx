import type {ReactNode} from "react";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";

/** Present only a caller-verified empty state, never a failed or unknown query. */
export function CompactEmptyState({message,icon,action,detail}:{
 message:string;icon:Parameters<typeof LibraryIcon>[0]["name"];action?:ReactNode;detail?:ReactNode;
}){
 return <div className="coach-empty-agenda"><LibraryIcon name={icon}/>
  <div><p role="status">{message}</p>{detail}</div>{action}
 </div>;
}
