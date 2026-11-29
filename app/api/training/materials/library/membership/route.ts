import type {NextRequest} from "next/server";
import {handleMaterialLibrary} from "@/lib/material-library-http";
import {dispatchMaterialLibrary} from "@/lib/server/material-library-dispatch";
export const dynamic="force-dynamic";
export async function POST(request:NextRequest){return handleMaterialLibrary(request,dispatchMaterialLibrary);}
export async function DELETE(request:NextRequest){return handleMaterialLibrary(request,dispatchMaterialLibrary);}
