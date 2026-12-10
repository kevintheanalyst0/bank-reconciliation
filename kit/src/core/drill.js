// Drill-down hierarchies, e.g. year -> month -> day, or category -> product.
// Drilling down filters the engine on the level just left; drilling up removes that filter.

export class DrillPath {
  /** levels: column names from the broadest to the finest. */
  constructor(engine, levels) {
    if (!levels || levels.length < 2) throw new Error("Una jerarquía necesita al menos dos niveles");
    this.engine = engine;
    this.levels = levels;
    this.level = 0;
    this.path = [];
  }

  /** Column to group by at the current level. */
  get dimension() { return this.levels[this.level]; }
  get canDrillDown() { return this.level < this.levels.length - 1; }
  get canDrillUp() { return this.level > 0; }

  down(value) {
    if (!this.canDrillDown) return false;
    this.engine.setIn(this.levels[this.level], [value]);
    this.path.push(value);
    this.level++;
    return true;
  }

  up() {
    if (!this.canDrillUp) return false;
    this.level--;
    this.path.pop();
    this.engine.clear(this.levels[this.level]);
    return true;
  }

  reset() {
    while (this.up());
  }

  /** [{column, value}] for a breadcrumb such as "2026 > 2026-11". */
  breadcrumb() {
    return this.path.map((value, i) => ({ column: this.levels[i], value }));
  }

  /** Recompute level and path from the engine's filters (after chips, slicers or a restored view changed them). */
  syncFromEngine() {
    let level = 0;
    const path = [];
    while (level < this.levels.length - 1) {
      const sel = this.engine.selected(this.levels[level]);
      if (sel.length === 1) { path.push(sel[0]); level++; } else break;
    }
    this.level = level;
    this.path = path;
  }

  snapshot() { return { level: this.level, path: [...this.path] }; }

  /** Restore after the engine filters were restored (the filters already hold the path). */
  restore(state) {
    this.level = Math.min(Math.max(0, state?.level | 0), this.levels.length - 1);
    this.path = (state?.path || []).slice(0, this.level);
  }
}
