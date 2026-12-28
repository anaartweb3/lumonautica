import { hosted } from "../../target/hosted/api/hosted.js";

// Vercel keeps this module alive for overlapping requests on a warm instance.
export default { fetch: hosted(process.env) };
