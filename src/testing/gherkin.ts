// A small reader for Gherkin feature files: Feature, Background, Scenario, the steps (Given, When,
// Then, And, But) with their data tables, tags, and comments. Enough for the scenarios an application
// writes against the runtime; Scenario Outline and doc strings are not read.

export type Step = { keyword: string; text: string; line: number; table?: string[][] };
export type Scenario = { name: string; line: number; tags: string[]; steps: Step[] };
export type Feature = { uri: string; name: string; line: number; tags: string[]; background?: Scenario; scenarios: Scenario[] };

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function parseFeature(text: string, uri: string): Feature {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const feature: Feature = { uri, name: "", line: 1, tags: [], scenarios: [] };
  let tags: string[] = [];
  let current: Scenario | undefined;
  let lastStep: Step | undefined;
  let lastKeyword = "Given";
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    if (line.startsWith("@")) { tags.push(...line.split(/\s+/).filter((t) => t.startsWith("@"))); return; }
    let m = line.match(/^Feature:\s*(.*)$/);
    if (m) { Object.assign(feature, { name: m[1], line: i + 1, tags }); tags = []; return; }
    m = line.match(/^Background:\s*(.*)$/);
    if (m) { current = feature.background = { name: m[1], line: i + 1, tags: [], steps: [] }; tags = []; return; }
    m = line.match(/^Scenario:\s*(.*)$/);
    if (m) { current = { name: m[1], line: i + 1, tags: [...feature.tags, ...tags], steps: [] }; feature.scenarios.push(current); tags = []; return; }
    if (line.startsWith("|") && lastStep) { (lastStep.table ??= []).push(cells(line)); return; }
    m = line.match(/^(Given|When|Then|And|But|\*)\s+(.*)$/);
    if (m && current) {
      const keyword = ["And", "But", "*"].includes(m[1]) ? lastKeyword : m[1];
      lastKeyword = keyword;
      lastStep = { keyword, text: m[2], line: i + 1 };
      current.steps.push(lastStep);
    }
  });
  return feature;
}

/** A table's rows as objects, by its header row. */
export const rowsOf = (table: string[][] = []) => table.slice(1).map((row) => Object.fromEntries(table[0].map((h, i) => [h, row[i] ?? ""])));
