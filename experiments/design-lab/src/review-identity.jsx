import {useState} from "react";
import * as A from "./ark.jsx";

const labels={
 en:{appearance:"Appearance",initials:"Initials / default",photo:"Choose image",remove:"Reset",icon:"Icon",error:"Choose a PNG, JPEG or WebP under 2 MB.",student:"Student avatar",teacher:"Trainer avatar",workplace:"Workplace icons",add:"Add student",name:"Student name",cancel:"Cancel",save:"Save",details:"Details",history:"Learning history",next:"Next lesson",none:"No lesson scheduled",strength:"Coach strength",rating:"Lichess rating",unknown:"Not recorded",notes:"Coach notes",edit:"Edit",noHistory:"No lesson records yet",demo:"Preview only · changes stay in this tab"},
 he:{appearance:"מראה",initials:"ראשי תיבות / ברירת מחדל",photo:"בחירת תמונה",remove:"איפוס",icon:"סמל",error:"יש לבחור PNG, JPEG או WebP עד 2MB.",student:"תמונת תלמיד",teacher:"תמונת מאמן",workplace:"סמלי מקומות עבודה",add:"הוספת תלמיד",name:"שם התלמיד",cancel:"ביטול",save:"שמירה",details:"פרטים",history:"היסטוריית למידה",next:"השיעור הבא",none:"אין שיעור מתוכנן",strength:"רמה לפי המאמן",rating:"דירוג ליצ'ס",unknown:"לא תועד",notes:"הערות מאמן",edit:"עריכה",noHistory:"אין שיעורים מתועדים",demo:"תצוגת דמה בלבד · השינויים נשארים בכרטיסייה"},
 ru:{appearance:"Оформление",initials:"Инициалы / по умолчанию",photo:"Выбрать изображение",remove:"Сбросить",icon:"Значок",error:"Выберите PNG, JPEG или WebP до 2 МБ.",student:"Аватар ученика",teacher:"Аватар тренера",workplace:"Значки мест работы",add:"Добавить ученика",name:"Имя ученика",cancel:"Отмена",save:"Сохранить",details:"Данные",history:"История обучения",next:"Следующий урок",none:"Нет запланированных уроков",strength:"Оценка тренера",rating:"Рейтинг Lichess",unknown:"Нет данных",notes:"Заметки тренера",edit:"Изменить",noHistory:"Уроков пока нет",demo:"Демо · изменения только в этой вкладке"}
};
export const appearanceWords=locale=>labels[locale]||labels.en;
const glyphs={
 person:"M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a8 8 0 0 1 16 0v2",
 school:"M3 21V9l9-6 9 6v12H3 M9 21v-6h6v6 M8 10h.01 M16 10h.01",
 home:"M3 10l9-7 9 7v11h-6v-7H9v7H3z",
 rook:"M5 3h4v4h6V3h4v7l-3 3v4l3 3v1H5v-1l3-3v-4l-3-3z",
 book:"M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15",
 trophy:"M8 3h8v8a4 4 0 0 1-8 0z M8 5H4v3a4 4 0 0 0 4 4 M16 5h4v3a4 4 0 0 1-4 4 M12 15v5 M8 21h8",
 target:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10 M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2",
 globe:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M3 12h18 M12 3c5 5 5 13 0 18-5-5-5-13 0-18",
 star:"M12 3l2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.6-4.5 6.4-.9z",
 briefcase:"M3 7h18v14H3z M8 7V3h8v4 M3 12h18 M10 12v3h4v-3",
 laptop:"M5 3h14v13H5z M3 17h18l1 4H2z",
 heart:"M12 21 4 13C-2 7 6 1 12 7c6-6 14 0 8 6z"
};
const accents=["iris","champagne","sage","blue","rose","slate"];
const iconNames={en:["Person","School","Home","Rook","Book","Trophy","Target","Globe","Star","Briefcase","Laptop","Heart"],he:["אדם","בית ספר","בית","צריח","ספר","גביע","מטרה","גלובוס","כוכב","תיק","מחשב","לב"],ru:["Человек","Школа","Дом","Ладья","Книга","Кубок","Цель","Глобус","Звезда","Портфель","Ноутбук","Сердце"]};
function Glyph({id}){return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={glyphs[id]||glyphs.person}/></svg>}
export function IdentityMark({name,identity={},size=38,defaultIcon}){const initials=name.trim().split(/\s+/u).slice(0,2).map(n=>Array.from(n)[0]||"").join("").toUpperCase()||"?";return <span className="review-identity" data-accent={identity.accent||"iris"} style={{width:size,height:size}} aria-hidden="true">{identity.image?<img alt="" src={identity.image}/>:identity.icon||defaultIcon?<Glyph id={identity.icon||defaultIcon}/>:initials}</span>}
export function IdentityPicker({name,identity={},onChange,locale,kind,defaultIcon,size=42}){
 const w=appearanceWords(locale),[open,setOpen]=useState(false),[error,setError]=useState("");
 const label=w[kind]||w.appearance;
 async function read(e){const f=e.target.files?.[0];e.target.value="";if(!f)return;if(!["image/png","image/jpeg","image/webp"].includes(f.type)||f.size>2*1024*1024){setError(w.error);return}try{const bitmap=await createImageBitmap(f);const canvas=document.createElement("canvas");canvas.width=canvas.height=256;const edge=Math.min(bitmap.width,bitmap.height);canvas.getContext("2d").drawImage(bitmap,(bitmap.width-edge)/2,(bitmap.height-edge)/2,edge,edge,0,0,256,256);bitmap.close();onChange({...identity,image:canvas.toDataURL("image/webp",.86),icon:null});setError("");setOpen(false)}catch{setError(w.error)}}
 return <><button type="button" className="review-identity-trigger" aria-label={label+" — "+name} title={label} onClick={()=>{setError("");setOpen(true)}}><IdentityMark name={name} identity={identity} size={size} defaultIcon={defaultIcon}/><span className="review-edit-mark" aria-hidden="true">✎</span></button><A.Modal open={open} onOpenChange={setOpen} label={label}><p className="detail-meta">{name}</p><div className="review-icon-grid">{Object.keys(glyphs).map((id,i)=><button type="button" key={id} aria-label={iconNames[locale]?.[i]||id} aria-pressed={identity.icon===id&&!identity.image} onClick={()=>{onChange({...identity,icon:id,image:null});setOpen(false)}}><IdentityMark name={name} identity={{icon:id,accent:identity.accent}} size={40}/></button>)}</div><div className="review-colors">{accents.map(accent=><button key={accent} type="button" aria-label={accent} aria-pressed={identity.accent===accent} onClick={()=>onChange({...identity,accent})}><IdentityMark name="" identity={{accent,icon:"star"}} size={32}/></button>)}</div><label className="review-file">{w.photo}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={read}/></label>{error&&<p role="alert">{error}</p>}<button type="button" onClick={()=>{onChange({});setOpen(false)}}>{w.initials}</button><small>{w.demo}</small></A.Modal></>
}
export function ReviewStudent({student,identity,onIdentity,onUpdate,locale,next,onNext,workplaces,workplaceIdentities}){
 const w=appearanceWords(locale),[edit,setEdit]=useState(false),[draft,setDraft]=useState(student.name),[note,setNote]=useState(student.note||"");
 return <div className="review-inspector">
 <div className="review-person"><IdentityPicker name={student.name} identity={identity} onChange={onIdentity} locale={locale} kind="student" size={84}/><div>{edit?<form onSubmit={e=>{e.preventDefault();if(draft.trim()){onUpdate({name:draft.trim()});setEdit(false)}}}><input aria-label={w.name} value={draft} onChange={e=>setDraft(e.target.value)} autoFocus/><button type="submit">{w.save}</button></form>:<h1><bdi>{student.name}</bdi> <button className="icon-button" aria-label={w.edit} onClick={()=>{setDraft(student.name);setEdit(true)}}>✎</button></h1>}<div className="review-workplaces">{workplaces.map(name=><span key={name}><IdentityMark name={name} identity={workplaceIdentities[name]} defaultIcon="school" size={22}/>{name}</span>)}</div></div></div>
 <div className="review-instruments"><div><div className="review-dial" style={{"--progress":(student.strength||0)*10+"%"}}><strong>{student.strength??"—"}</strong></div><small>{w.strength}</small><input aria-label={w.strength} type="range" min="1" max="10" value={student.strength||1} onChange={e=>onUpdate({strength:Number(e.target.value)})}/></div><div><strong className="review-rating">{student.rating??"—"}</strong><small>{w.rating}</small></div></div>
 <section className="review-next"><h2>{w.next}</h2>{next?<button className="record-row" onClick={onNext}><strong>{next.title}</strong><span>{next.time}</span></button>:<p className="detail-meta">{w.none}</p>}</section>
 <section><h2>{w.history}</h2><p>{student.history||w.noHistory}</p></section>
 <section><h2>{w.notes}</h2><textarea aria-label={w.notes} value={note} onChange={e=>setNote(e.target.value)}/><button type="button" onClick={()=>onUpdate({note})}>{w.save}</button></section>
 <small className="detail-meta">{w.demo}</small></div>
}
