import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {successorCheckoutReview,successorCheckoutExpire} from "@/lib/server/successor-stripe";
import {teacherBillingCheckout} from "@/lib/server/teacher-billing-operations";
async function teacher(){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();
 return user?{db,id:user.id,email:user.email}:null;
}
function failure(error:unknown){
 return NextResponse.json({error:error instanceof Error?error.message:"Billing operation unavailable"},{status:500});
}
import {browserApiOrigin} from "@/lib/server/http";
export async function POST(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
 const auth=await teacher();if(!auth)return NextResponse.json({error:"Unauthorized"},{status:401});
 try{return await teacherBillingCheckout(auth.db,auth.id,(await params).id,browserApiOrigin(req),await req.json().catch(()=>null));}
 catch(error){return failure(error);}
}

export async function GET(_req:NextRequest,{params}:{params:Promise<{id:string}>}){
 const auth=await teacher();if(!auth)return NextResponse.json({error:"Unauthorized"},{status:401});
 try{return await successorCheckoutReview(auth.db,auth.id,(await params).id);}
 catch{return NextResponse.json({error:"Checkout unavailable"},{status:503});}
}
export async function DELETE(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
 const auth=await teacher();if(!auth)return NextResponse.json({error:"Unauthorized"},{status:401});
 try{return await successorCheckoutExpire(auth.db,auth.id,(await params).id,await req.json().catch(()=>null));}
 catch{return NextResponse.json({error:"Checkout expiry unavailable"},{status:503});}
}
