import {ArkButton} from "@/components/ui/ark-controls";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
/** Adopt beside scalar controls. Labels remain accessible; commit/cancel never duplicate a field editor. */
export function InlineCommitActions({saveLabel,cancelLabel,dirty,busy=false,valid=true,onCancel}:{saveLabel:string;cancelLabel:string;dirty:boolean;busy?:boolean;valid?:boolean;onCancel:()=>void}){
 if(!dirty&&!busy)return null;
 return <div className="ccp-inline-commit-actions" data-dirty={dirty} aria-busy={busy||undefined}>
  <ArkButton type="submit" aria-label={saveLabel} title={saveLabel} disabled={busy||!dirty||!valid} className="ccp-inline-commit-save"><LibraryIcon name="check"/></ArkButton>
  <ArkButton type="button" aria-label={cancelLabel} title={cancelLabel} disabled={busy||!dirty} className="ccp-inline-commit-cancel" onClick={onCancel}><LibraryIcon name="close"/></ArkButton>
 </div>;
}
