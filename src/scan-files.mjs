// Greenlit's project scan over files held in memory (greenlitlab, the version in package.json): no disk, git or network.
// `launch-blockers install` copies the real file next to the guard, with scan.mjs, so the installed guard needs no download.
export { scanFiles, HOSTED_LIMITS } from "greenlitlab/src/scan-files.mjs";
