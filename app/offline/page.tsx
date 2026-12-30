import Link from "next/link";
import {getTranslations} from "next-intl/server";

/** Cache-safe: no images, provider calls, user data or externally loaded CSS. */
export async function generateMetadata(){
  const t=await getTranslations("offline");
  return {title:t("title")};
}
export default async function OfflinePage(){
  const t=await getTranslations("offline");
  return <main style={{minHeight:"100dvh",display:"grid",placeItems:"center",padding:"1rem",boxSizing:"border-box",fontFamily:"system-ui,sans-serif",background:"#1C1D23",color:"#F1F2F8"}}>
    <section style={{textAlign:"center",display:"grid",justifyItems:"center",gap:"0.85rem",width:"min(100%,25rem)",padding:"clamp(1rem,5vw,2rem)",borderRadius:"1.5rem",background:"#272932",border:"1px solid #686C80",boxSizing:"border-box",overflowWrap:"anywhere"}}>
      <svg aria-hidden="true" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#B3A9E8" strokeWidth="1.7" strokeLinecap="round"><path d="M3 9a15 15 0 0 1 18 0M6 13a9 9 0 0 1 12 0M10 17a3 3 0 0 1 4 0M12 21h.01M3 3l18 18"/></svg>
      <h1 style={{fontSize:"1.35rem",fontWeight:650,margin:0,lineHeight:1.2}}>{t("title")}</h1>
      <p style={{fontSize:"0.95rem",color:"#BBC0D0",maxWidth:"24rem",margin:0,lineHeight:1.5}}>{t("detail")}</p>
      <Link href="/" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:"1rem",background:"#B3A9E8",color:"#1C1D23",padding:"12px 20px",borderRadius:"14px",minHeight:"44px",fontWeight:650,textDecoration:"none",boxSizing:"border-box"}}>{t("retry")}</Link>
    </section>
  </main>;
}
