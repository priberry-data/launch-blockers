// Claude Code on Windows has a PowerShell tool beside Bash. This rewrites a PowerShell command into the shell form that
// classify.mjs reads. It is for reading only: the result is never run. Quoted text stays quoted, so a commit message that
// mentions a deploy is still only text.
const WORDS = [
  [/^(set-location|sl|chdir|push-location|pushd)$/i, "cd"],
  [/^(invoke-expression|iex)$/i, "eval"],
];

export function fromPowerShell(src) {
  let out = "";
  let word = ""; // the unquoted word being read
  let first = true; // is it the first word of a command?
  const n = src.length;
  const sq = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
  const endWord = () => {
    if (!word) return;
    let w = word;
    // $out = vercel --prod: what follows the = is the command.
    const set = first && /^\$[\w:]+(\+?=)?/.exec(w);
    if (set) {
      const eq = set[1] ? null : /^\s*\+?=\s*/.exec(src.slice(i));
      if (eq) i += eq[0].length;
      if (eq || set[1]) {
        word = w.slice(set[0].length);
        if (!word && /['"]/.test(src[i] ?? "")) out += "echo "; // $x = 'text' is only text
        return endWord();
      }
    }
    if (first) {
      w = w.replace(/\.(cmd|exe|bat)$/i, "");
      const known = WORDS.find(([re]) => re.test(w));
      if (known) w = known[1];
      // powershell -Command "..." and cmd /c ... run what follows, like sh -c.
      else if (/(^|\/)(powershell|pwsh)$/i.test(w)) {
        const m = /^\s+(?:-(?!c(?:ommand)?\s)[a-z]+(?:\s+(?!-)[\w.]+)?\s+)*-c(?:ommand)?(?=\s)/i.exec(src.slice(i));
        if (m) { w = "bash -c"; i += m[0].length; }
      } else if (/(^|\/)cmd$/i.test(w)) {
        const m = /^\s+(?:\/[a-z]\s+)*\/[ck](?=\s)/i.exec(src.slice(i));
        if (m) { w = "env"; i += m[0].length; }
      } else if (/^(start-process|saps|start)$/i.test(w)) {
        // Start-Process [-FilePath] vercel [-ArgumentList] '--prod','x' [-Wait]: the program and its arguments, in order.
        const m = /^[^;|&\n]*/.exec(src.slice(i))[0];
        i += m.length;
        w = `env ${m.replace(/(^|\s)-(filepath|argumentlist|args|wait|nonewwindow|passthru)\b/gi, " ").replace(/(^|\s)-(workingdirectory|windowstyle|verb)\s+\S+/gi, " ").replace(/["',]/g, " ").replace(/\\/g, "/").replace(/\.(cmd|exe|bat)\b/gi, "")}`;
      }
    }
    out += w;
    word = "";
    first = false;
  };
  let i = 0;
  while (i < n) {
    const c = src[i];
    const here = /^@(['"])[ \t]*\r?\n([\s\S]*?)\r?\n\1@/.exec(src.slice(i));
    if (here) { endWord(); out += sq(here[2]); i += here[0].length; first = false; continue; }
    if (c === "`") {
      if (src[i + 1] === "\n") i += 2;
      else if (src[i + 1] === "\r" && src[i + 2] === "\n") i += 3;
      else { word += `\\${src[i + 1] ?? ""}`; i += 2; }
      continue;
    }
    if (c === "'") {
      let t = "";
      for (i++; i < n; i++) {
        if (src[i] !== "'") t += src[i];
        else if (src[i + 1] === "'") { t += "'"; i++; } else break;
      }
      if (i >= n) return src; // no closing quote: classify calls that unreadable
      i++;
      const start = first && !word;
      endWord();
      t = t.replace(/\\/g, "/");
      out += sq(start ? t.replace(/\.(cmd|exe|bat)$/i, "") : t);
      first = false;
      continue;
    }
    if (c === '"') {
      const start = first && !word;
      let t = "";
      for (i++; i < n; i++) {
        if (src[i] === "`") { t += /["$\\]/.test(src[i + 1] ?? "") ? `\\${src[i + 1]}` : " "; i++; }
        else if (src[i] === '"' && src[i + 1] === '"') { t += '\\"'; i++; }
        else if (src[i] === '"') break;
        else t += src[i] === "\\" ? "/" : src[i];
      }
      if (i >= n) return src;
      i++;
      endWord();
      out += `"${start ? t.replace(/\.(cmd|exe|bat)$/i, "") : t}"`;
      first = false;
      continue;
    }
    if (c === "#" && !word) { while (i < n && src[i] !== "\n") i++; continue; }
    if (/\s/.test(c) || ";|&(){}".includes(c)) {
      endWord();
      // endWord may have moved past this character (powershell -c, cmd /c, Start-Process).
      if (src[i] !== c) continue;
      out += c === "\r" ? "" : c;
      if (/[;|&(){}\n]/.test(c)) first = true;
      i++;
      continue;
    }
    word += c === "\\" ? "/" : c;
    i++;
  }
  endWord();
  return out;
}
