export type TrieEntry<T> = { label: string; weight: number; value: T };

type Node = { children: Map<string, Node>; top: number[] };

/**
 * Prefix trie for autocomplete. Each entry is indexed at every word start, so
 * "eng" matches "Software Engineer". Each node keeps its top-k entries by
 * weight, so a lookup costs O(prefix length + k).
 */
export class Trie<T> {
  private readonly root: Node = { children: new Map(), top: [] };
  private readonly entries: TrieEntry<T>[] = [];

  constructor(private readonly k = 8) {}

  static normalize(s: string): string {
    return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
  }

  insert(entry: TrieEntry<T>): void {
    const idx = this.entries.push(entry) - 1;
    const text = Trie.normalize(entry.label);
    const starts = [0];
    for (let i = 1; i < text.length; i++) if (/[\s\-/(,&]/.test(text[i - 1]!) && /[a-z0-9]/.test(text[i]!)) starts.push(i);
    const visited = new Set<Node>();
    for (const s of starts) {
      let node = this.root;
      for (let i = s; i < text.length; i++) {
        const ch = text[i]!;
        let next = node.children.get(ch);
        if (!next) {
          next = { children: new Map(), top: [] };
          node.children.set(ch, next);
        }
        node = next;
        if (!visited.has(node)) {
          visited.add(node);
          this.offer(node, idx);
        }
      }
    }
  }

  search(prefix: string, limit = this.k): TrieEntry<T>[] {
    const p = Trie.normalize(prefix);
    if (!p) return [];
    let node: Node | undefined = this.root;
    for (const ch of p) {
      node = node.children.get(ch);
      if (!node) return [];
    }
    return node.top.slice(0, limit).map((i) => this.entries[i]!);
  }

  get size(): number {
    return this.entries.length;
  }

  private offer(node: Node, idx: number): void {
    const w = this.entries[idx]!.weight;
    const top = node.top;
    if (top.length === this.k && this.entries[top[top.length - 1]!]!.weight >= w) return;
    let pos = top.length;
    while (pos > 0 && this.entries[top[pos - 1]!]!.weight < w) pos--;
    top.splice(pos, 0, idx);
    if (top.length > this.k) top.pop();
  }
}
