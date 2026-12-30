import type {ReactNode} from "react";
import {PublicHeader} from "./PublicHeader";

/** Same public shell and accessible locale controls for reading pages; legal
 * content and availability remain owned by the caller. */
export function PublicDocumentFrame({children,footer}:{children:ReactNode;footer?:ReactNode}){
 return <div className="ccp-public-frame ccp-public-document">
  <PublicHeader/>
  <main className="ccp-public-document-body">{children}</main>
  {footer&&<footer className="ccp-public-document-footer">{footer}</footer>}
 </div>;
}
