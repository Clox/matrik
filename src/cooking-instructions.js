export function instructionParts(text) {
  const lines = String(text || "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const numbered = lines.map((line) => /^\d+[.)]\s+/.test(line));
  if (!numbered.some(Boolean)) return { before: [], steps: lines, after: [] };
  const first = numbered.indexOf(true);
  const last = numbered.lastIndexOf(true);
  const before = lines.slice(0, first);
  const after = lines.slice(last + 1);
  const steps = [];
  for (let index = first; index <= last; index++) {
    if (numbered[index]) steps.push(lines[index].replace(/^\d+[.)]\s+/, ""));
    else if (steps.length) steps[steps.length - 1] += `\n${lines[index]}`;
  }
  return { before, steps, after };
}
