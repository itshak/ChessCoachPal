const paths={
 wallet:"M3 7h16v13H3zM3 7V5l13-3v5M21 11h-6v5h6z",
 shield:"M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-5",
 plus:"M5 12h14M12 5v14",
 report:"M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h4",
 globe:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20",

 people:"M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M13 6.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 3a4 4 0 0 1 0 7.5M18 13a5 5 0 0 1 4 5v2",
 lesson:"M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM7 2v5M17 2v5M3 10h18M8 15l3 3 5-5",
 clock:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
 assigned:"M3 4l18 8-18 8 3-8-3-8ZM6 12h15",
 taught:"M3 4h18v13H3zM12 17v4m-5 0 5-4 5 4M8 13l4-4 3 2 3-4",
 completed:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 12l3 3 5-6",
 code:"M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16",

 game:"M5 20h14M6 17h12l-2-7 2-2V4h-3v2h-2V4h-2v2H9V4H6v4l2 2-2 7ZM8 10h8",
 puzzle:"M4 4h6a2.5 2.5 0 1 1 5 0h5v6a2.5 2.5 0 1 0 0 5v5h-6a2.5 2.5 0 1 0-5 0H4v-6a2.5 2.5 0 1 1 0-5Z",
 drill:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 12h.01",
 study_chapter:"M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4Q16 3 12 6v15",
 external_link:"M14 4h6v6M20 4 10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
 pencil:"M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4",
 link:"M10 13a4 4 0 0 0 6 0l4-4a4.25 4.25 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4.25 4.25 0 0 0 6 6l2-2",
 archived:"M3 4h18v4H3zM5 8v12h14V8M10 12h4",
 restore:"M3 5v6h6M3 11a9 9 0 1 1 2 7",
 root:"M3 5h7l3 3h8v12H3z",
 all:"M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
 uncategorized:"M3 13l4-9h10l4 9v6H3zM3 13h5l2 3h4l2-3h5",
 filter:"M3 5h18l-7 8v6l-4 2v-8z",
 addFolder:"M3 5h7l3 3h8v12H3zM12 11v6M9 14h6",
 search:"M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5",
 more:"M5 12h.01M12 12h.01M19 12h.01",
 download:"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
 flip:"M7 20V4L3 8m14-4v16l4-4",
 first:"M6 5v14M17 5l-7 7 7 7",previous:"M15 5l-7 7 7 7",
 next:"M9 5l7 7-7 7",last:"M18 5v14M7 5l7 7-7 7",
};
export function LibraryIcon({name}:{name:keyof typeof paths}){
 return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name==="more"?4:1.8} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
