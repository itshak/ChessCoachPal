"use client";

import {createContext} from "react";

// Navigation intent only. The signed page keeps ownership of its own rows.
export const WorkspaceDestination=createContext<{href:string;owner:string;scope:string}|null>(null);
