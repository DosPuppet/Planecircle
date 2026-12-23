/**
 * What a diorama built again no longer shows, thrown away once the new one has been drawn. three.js drops a shader with the
 * last material that uses it: thrown away first, the old parts would take theirs with them, and the new ones, though the
 * same, would be compiled again (one to three seconds, against a quarter of a second to build).
 */
export class Retired {
  private parts: { dispose(): void }[] = [];
  private pictures = 0;

  add(parts: readonly { dispose(): void }[]): void {
    this.parts.push(...parts);
    this.pictures = 0;
  }

  /** Before each picture: two drawn since the last parts came (a mirror may skip one), they go. */
  step(): void {
    if (this.parts.length && ++this.pictures > 2) this.dispose();
  }

  dispose(): void {
    for (const p of this.parts) p.dispose();
    this.parts = [];
  }
}
