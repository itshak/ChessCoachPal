import Link from "next/link";
import {BrandMark,Wordmark} from "@/components/brand/BrandMark";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {LanguageSwitcher} from "@/components/locale/LanguageSwitcher";

/** Consistent compact brand/navigation for the public, read-only surfaces. */
export function PublicHeader({signIn}:{signIn?:string}){
 return <header className="ccp-public-header">
  <div className="ccp-public-header-inner">
   <Link href="/" className="ccp-public-brand"><BrandMark size={36} className="h-9 w-9" alt=""/><Wordmark/></Link>
   <div className="flex flex-wrap items-center gap-3">
    <LanguageSwitcher compact/>
    {signIn&&<Link href="/login" className="ccp-public-header-login" aria-label={signIn} title={signIn}><LibraryIcon name="next"/><span>{signIn}</span></Link>}
   </div>
  </div>
 </header>;
}
