// The AI toolchain checks are Crumple's (crumplelab, the version in package.json): one file, shared, so
// `crumple scan` and `launch-blockers check` give the same answer for the same repository.
// `launch-blockers install` copies the real file next to the guard, so the installed guard needs no download.
export * from "crumplelab/src/toolchain.mjs";
