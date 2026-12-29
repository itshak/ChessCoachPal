"use client";

import Link from "next/link";
import {useLocale,useTranslations} from "next-intl";
import {createContext,useContext,type ReactNode} from "react";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {StudentRating} from "@/components/teacher/StudentOverviewInstruments";
import {OpeningStudent} from "@/components/ui/opening-student";
import {StrengthDial} from "@/components/ui/strength-dial";

export type RosterIdentity={
 id:string;name:string;level:string|null;archived:boolean;strength:number|null;automatic:boolean;
 lichess:number|null;chesscom:number|null;ratings:unknown;
};
export const StudentSelection=createContext<{
 selected?:string;open:(row:RosterIdentity,href:string)=>void;
}|null>(null);

export function StudentLink({row,href,children}:{row:RosterIdentity;href:string;children:ReactNode}){
 const selection=useContext(StudentSelection);
 const current="page" as const;
 return <Link href={href} prefetch={false} aria-current={selection?.selected===row.id?current:undefined}
   id={"student-row-"+row.id} data-student-directory-id={row.id} className="ccp-student-link"
   onNavigate={e=>{
     if(!selection)return;
     e.preventDefault();
     selection.open(row,href);
   }}>{children}</Link>;
}

// Only the already authorized roster projection can be shown before the
// destination arrives. No previous learner content, edit controls or guesses.
export function InstantStudent({row,href,back}:{row:RosterIdentity;href:string;back:string}){
 const t=useTranslations("studentDetail"),st=useTranslations("students"),nav=useTranslations("nav");
 const locale=useLocale();
 return <OpeningStudent row={row} href={href} back={back}>
   <div className="ccp-student-instruments">
    <div className="ccp-student-v3-tile ccp-student-strength-tile">
     <StrengthDial value={row.strength} label={t("strengthShort")} unsetLabel={st("notAssessed")} disabled readOnly decimals={row.automatic?1:0} locale={locale} onCommit={()=>{}}/>
    </div>
    <StudentRating provider="Lichess" value={row.lichess} ratings={row.ratings} href={href+"#student-ratings"}/>
    <StudentRating provider="Chess.com" value={row.chesscom} ratings={row.ratings} href={href+"#student-ratings"}/>
    <Link className="ccp-student-v3-tile" href={href+"#student-learning"} prefetch={false} aria-label={nav("lessons")} title={nav("lessons")}><LibraryIcon name="lesson"/></Link>
   </div>
 </OpeningStudent>;
}
