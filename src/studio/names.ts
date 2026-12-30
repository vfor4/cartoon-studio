/** "Con Mèo Đen!" -> "con-meo-den" */
export const slug = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';

/** A readable id that nobody uses yet. The project file, and later the AI, use these ids. */
export function freeId(name: string, taken: (id: string) => boolean): string {
  const base = slug(name);
  let id = base, n = 2;
  while (id === 'narrator' || id === 'camera' || id in {} || taken(id)) id = `${base}-${n++}`;
  return id;
}
