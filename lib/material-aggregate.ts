/** Deterministic, full-filtered-history material summary. Claims are teacher-attested evidence, not inferred mastery. */
export type MaterialSummaryRow = {
  id:string;studentId:string;sessionId:string|null;materialId:string;
  stage:"assigned"|"taught"|"completed";label:string|null;
};
const stageCount=()=>({assigned:0,taught:0,completed:0});
export function summarizeMaterialClaims(rows:MaterialSummaryRow[]){
  const students=new Set<string>();
  const sessions=new Set<string>();
  const groupSessionStages=new Set<string>();
  const studentMaterialStages=new Set<string>();
  const stages=stageCount();
  const materials=new Map<string,{materialId:string;label:string|null;
    claims:ReturnType<typeof stageCount>;students:Set<string>;sessions:Set<string>}>();
  for(const row of rows){
    students.add(row.studentId);
    if(row.sessionId){
      sessions.add(row.sessionId);
      groupSessionStages.add(JSON.stringify([row.sessionId,row.materialId,row.stage]));
    }
    studentMaterialStages.add(JSON.stringify([row.studentId,row.materialId,row.stage]));
    stages[row.stage]++;
    let item=materials.get(row.materialId);
    if(!item){
      item={materialId:row.materialId,label:row.label,claims:stageCount(),
        students:new Set(),sessions:new Set()};
      materials.set(row.materialId,item);
    }
    item.claims[row.stage]++;
    item.students.add(row.studentId);
    if(row.sessionId)item.sessions.add(row.sessionId);
  }
  return {
    evidenceClaims:rows.length,studentCount:students.size,sessionCount:sessions.size,
    uniqueSessionMaterialStageCount:groupSessionStages.size,
    uniqueStudentMaterialStageCount:studentMaterialStages.size,
    stages,
    materials:[...materials.values()].map(r=>({
      materialId:r.materialId,label:r.label,stages:r.claims,
      studentCount:r.students.size,sessionCount:r.sessions.size,
    })).sort((a,b)=>(a.label??"").localeCompare(b.label??"")||a.materialId.localeCompare(b.materialId)),
  };
}

type LinkedLesson={id:string;title:string;startsAt:string;timezone:string};
export type MaterialUseRow=Pick<MaterialSummaryRow,"studentId"|"sessionId"|"stage">&{name:string|null;date:string;lesson?:LinkedLesson};
export function summarizeMaterialUse(rows:MaterialUseRow[],offset:number,limit:number){
 const people=new Map<string,{studentId:string;name:string|null;lastUse:string|null;assigned:boolean;taught:boolean;completed:boolean}>();
 const lessons=new Map<string,LinkedLesson>();
 let lastUse:string|null=null;
 for(const row of rows){
  const person=people.get(row.studentId)??{studentId:row.studentId,name:row.name,lastUse:null,assigned:false,taught:false,completed:false};
  person[row.stage]=true;
  if(row.stage!=="assigned"){
   if(row.sessionId)lessons.set(row.sessionId,row.lesson??{id:row.sessionId,title:"",startsAt:row.date,timezone:"UTC"});
   if(!person.lastUse||person.lastUse<row.date)person.lastUse=row.date;
   if(!lastUse||lastUse<row.date)lastUse=row.date;
  }
  people.set(row.studentId,person);
 }
 const all=[...people.values()].sort((a,b)=>(b.lastUse??"").localeCompare(a.lastUse??"")||a.studentId.localeCompare(b.studentId));
 const sessions=[...lessons.values()].sort((a,b)=>Date.parse(b.startsAt)-Date.parse(a.startsAt)||a.id.localeCompare(b.id));
 return {sessions:sessions.slice(offset,offset+limit),students:all.filter(p=>p.lastUse).length,lessons:lessons.size,lastUse,
  assigned:all.filter(p=>p.assigned).length,taught:all.filter(p=>p.taught).length,completed:all.filter(p=>p.completed).length,
  people:all.slice(offset,offset+limit),nextOffset:offset+limit<all.length?offset+limit:null};
}
