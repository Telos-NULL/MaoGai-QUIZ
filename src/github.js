import { client } from "./sync/platform.js";
export const github = (...args) => client("github", ...args);
