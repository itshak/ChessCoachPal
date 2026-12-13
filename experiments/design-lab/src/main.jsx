// The working product prototype is the default. Historical comparison remains reproducible.
if(import.meta.env.MODE==="review"||new URLSearchParams(location.search).get("review")==="1")import("./review-prototype.jsx");
else if(new URLSearchParams(location.search).get("lab")==="1")import("./comparison.jsx");
else import("./prototype.jsx");
