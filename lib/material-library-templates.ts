import {z} from "zod";
import {libraryTemplateNodeSchema} from "@/lib/material-library-review-contract";
import {libraryLocale} from "@/lib/material-library-read-contract";
type Locale=z.infer<typeof libraryLocale>;
type Localized=readonly [string,string,string];
type Node=z.infer<typeof libraryTemplateNodeSchema>;
type Definition={id:"topics"|"levels"|"course";version:1;title:Localized;nodes:readonly (readonly [string,string|null,Localized])[]};
const definitions:readonly Definition[]=[
 {id:"topics",version:1,title:["Chess topics","נושאי שחמט","Темы шахмат"],nodes:[
  ["openings",null,["Openings","פתיחות","Дебюты"]],
  ["opening-principles","openings",["Opening principles","עקרונות הפתיחה","Принципы дебюта"]],
  ["middlegames",null,["Middlegames","משחק האמצע","Миттельшпиль"]],
  ["endgames",null,["Endgames","סיומים","Эндшпиль"]],
  ["pawn-endgames","endgames",["Pawn endgames","סיומי רגלים","Пешечные эндшпили"]],
  ["rook-endgames","endgames",["Rook endgames","סיומי צריחים","Ладейные эндшпили"]],
  ["tactics",null,["Tactics","טקטיקה","Тактика"]],
  ["strategy",null,["Strategy","אסטרטגיה","Стратегия"]],
 ]},
 {id:"levels",version:1,title:["Learning levels","רמות לימוד","Уровни обучения"],nodes:[
  ["beginner",null,["Beginner","מתחילים","Начинающие"]],
  ["rules","beginner",["Rules and basic mates","חוקים ומטים בסיסיים","Правила и простые маты"]],
  ["developing",null,["Developing","מתקדמים בלימוד","Продолжающие"]],
  ["calculation","developing",["Calculation practice","תרגול חישוב","Тренировка расчёта"]],
  ["advanced",null,["Advanced","מתקדמים","Продвинутые"]],
  ["analysis","advanced",["Game analysis","ניתוח משחקים","Анализ партий"]],
 ]},
 {id:"course",version:1,title:["Course scaffold","מבנה קורס","Структура курса"],nodes:[
  ["course",null,["My course","הקורס שלי","Мой курс"]],
  ["foundations","course",["Foundations","יסודות","Основы"]],
  ["practice","course",["Practice","תרגול","Практика"]],
  ["review","course",["Review","חזרה על החומר","Повторение"]],
  ["assessment","course",["Assessment materials","חומרי הערכה","Материалы для проверки"]],
 ]},
];
const index:Record<Locale,0|1|2>={en:0,he:1,ru:2};
/** Pure application data; fresh editable nodes per call, never persisted or
 * propagated to a teacher's library until that teacher reviews a mutation.
 */
export function libraryStarterTemplates(locale:Locale){
 const n=index[locale];
 return definitions.map(d=>{
  const orders=new Map<string|null,number>();
  const nodes:Node[]=d.nodes.map(([key,parentKey,names])=>{
   const order=orders.get(parentKey)??0;orders.set(parentKey,order+1);
   return libraryTemplateNodeSchema.parse({key,parentKey,name:names[n],description:"",order});
  });
  return {id:d.id,version:d.version,title:d.title[n],nodes};
 });
}
