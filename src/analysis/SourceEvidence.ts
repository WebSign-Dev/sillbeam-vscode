type SourceTree = Map<string, SourceTree | null>;

/** Source paths relative to one application, indexed by path component. */
export class SourceEvidence {
  private readonly root: SourceTree = new Map();

  add(parts: readonly string[]): void {
    let tree = this.root;
    for (let index = 0; index < parts.length - 1; index++) {
      const part = parts[index];
      let child = tree.get(part);
      if (!child) {
        child = new Map();
        tree.set(part, child);
      }
      tree = child;
    }
    const file = parts.at(-1);
    if (file !== undefined && !tree.has(file)) tree.set(file, null);
  }

  forget(parts: readonly string[]): boolean {
    if (parts.length === 0) {
      const hadSources = this.root.size > 0;
      this.root.clear();
      return hadSources;
    }
    let tree = this.root;
    const parents: SourceTree[] = [];
    for (let index = 0; index < parts.length; index++) {
      const child = tree.get(parts[index]);
      if (child === undefined) return false;
      parents.push(tree);
      if (index < parts.length - 1) {
        if (child === null) return false;
        tree = child;
      }
    }
    // Drop the whole branch and remove empty ancestors without scanning siblings.
    for (let index = parts.length - 1; index >= 0; index--) {
      parents[index].delete(parts[index]);
      if (parents[index].size > 0) break;
    }
    return true;
  }
}
