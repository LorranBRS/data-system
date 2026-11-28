import type { FieldRef, Page, Project, Role, ValueRef, Visual, VisualType } from '../types';
import { visualDef } from '../visuals/defs';
import { isNumericType } from '../engine/sql';
import { uid, useStore } from './store';

const S = () => useStore.getState();

export function findVisual(p: Project, id: string): { page: Page; visual: Visual } | null {
  for (const page of p.pages) {
    const visual = page.visuals.find((v) => v.id === id);
    if (visual) return { page, visual };
  }
  return null;
}

export function updateVisual(id: string, recipe: (v: Visual) => void, history = true) {
  S().mutate((p) => {
    const f = findVisual(p, id);
    if (f) recipe(f.visual);
  }, { history });
}

function nextPosition(page: Page, w: number) {
  const bottom = page.visuals.reduce((m, v) => Math.max(m, v.layout.y + v.layout.h), 0);
  // tenta encaixar na última linha
  const lastRow = page.visuals.filter((v) => v.layout.y + v.layout.h === bottom);
  const right = lastRow.reduce((m, v) => Math.max(m, v.layout.x + v.layout.w), 0);
  if (lastRow.length && right + w <= 24) return { x: right, y: lastRow[0].layout.y };
  return { x: 0, y: bottom };
}

export function addVisual(type: VisualType, fields?: Visual['fields']): string {
  const id = uid('v');
  const st = S();
  st.mutate((p) => {
    const page = p.pages.find((x) => x.id === st.activePageId) ?? p.pages[0];
    const def = visualDef(type);
    const pos = nextPosition(page, def.size.w);
    page.visuals.push({
      id, type, layout: { ...pos, w: def.size.w, h: def.size.h }, fields: fields ?? {}, filters: [],
      format: type === 'text' ? { text: '# Título\nDê um duplo clique para editar.' } : {},
    });
  });
  st.selectVisual(id);
  return id;
}

export function changeVisualType(id: string, type: VisualType) {
  updateVisual(id, (v) => {
    const oldDef = visualDef(v.type);
    const newDef = visualDef(type);
    const all = oldDef.roles.flatMap((r) => (v.fields[r.role] ?? []).map((f) => ({ f, kind: r.kind })));
    const dims = all.filter((x) => !('kind' in x.f)).map((x) => x.f);
    const vals = all.filter((x) => 'kind' in x.f).map((x) => x.f);
    const fields: Visual['fields'] = {};
    const take = (list: (FieldRef | ValueRef)[], n?: number) => list.splice(0, n ?? list.length);
    for (const r of newDef.roles) {
      if (r.role === 'tooltips') continue;
      if (r.kind === 'dim') { const x = take(dims, r.max ?? 1); if (x.length) fields[r.role] = x; }
      else if (r.kind === 'value') { const x = take(vals, r.max); if (x.length) fields[r.role] = x; }
      else { const x = [...take(dims), ...take(vals)]; if (x.length) fields[r.role] = x; }
    }
    v.type = type;
    v.fields = fields;
    v.drill = undefined;
  });
}

export type DragField = { kind: 'column'; table: string; column: string } | { kind: 'measure'; id: string };

export function toRoleItem(drag: DragField, roleKind: 'dim' | 'value' | 'any'): FieldRef | ValueRef | null {
  const st = S();
  if (drag.kind === 'measure') return roleKind === 'dim' ? null : { kind: 'measure', id: drag.id };
  const type = st.schemas[drag.table]?.find((c) => c.name === drag.column)?.type ?? '';
  const setting = st.project.columnSettings[`${drag.table}.${drag.column}`];
  const numeric = isNumericType(type) && !/id$/i.test(drag.column);
  if (roleKind === 'dim') return { table: drag.table, column: drag.column };
  if (roleKind === 'any') {
    if (setting?.summarize === 'none' || !numeric) return { table: drag.table, column: drag.column };
    return { kind: 'column', table: drag.table, column: drag.column, agg: (setting?.summarize as any) ?? 'sum' };
  }
  const agg = setting?.summarize && setting.summarize !== 'none' ? setting.summarize : numeric ? 'sum' : 'count';
  return { kind: 'column', table: drag.table, column: drag.column, agg };
}

export function addFieldToRole(visualId: string, role: Role, drag: DragField): boolean {
  const st = S();
  const f = findVisual(st.project, visualId);
  if (!f) return false;
  const def = visualDef(f.visual.type);
  const r = def.roles.find((x) => x.role === role);
  if (!r) return false;
  const item = toRoleItem(drag, r.kind);
  if (!item) { st.toast('Medidas não podem ser usadas neste campo. Use uma coluna.', 'error'); return false; }
  updateVisual(visualId, (v) => {
    const list = [...(v.fields[role] ?? [])];
    if (r.max === 1) list.splice(0, list.length, item);
    else if (r.max && list.length >= r.max) list.splice(r.max - 1, 1, item);
    else list.push(item);
    v.fields[role] = list;
    if (role === 'field') v.slicer = undefined;
    v.drill = v.drill ? { ...v.drill, path: [] } : undefined;
  });
  return true;
}

/** Adiciona um campo ao visual selecionado no primeiro papel compatível (clique no painel de campos). */
export function addFieldSmart(drag: DragField) {
  const st = S();
  const sel = st.selectedVisualId ? findVisual(st.project, st.selectedVisualId) : null;
  if (!sel) {
    if (drag.kind === 'measure') addVisual('card', { values: [{ kind: 'measure', id: drag.id }] });
    else {
      const item = toRoleItem(drag, 'any')!;
      if ('kind' in item) addVisual('card', { values: [item] });
      else addVisual('table', { values: [item] });
    }
    return;
  }
  const def = visualDef(sel.visual.type);
  const isValue = drag.kind === 'measure' || 'kind' in (toRoleItem(drag, 'any') ?? {});
  const order = def.roles.filter((r) => r.role !== 'tooltips' && r.role !== 'target');
  const pick =
    order.find((r) => r.kind === 'any') ??
    order.find((r) => (isValue ? r.kind === 'value' : r.kind === 'dim') && (!r.max || (sel.visual.fields[r.role]?.length ?? 0) < r.max)) ??
    order.find((r) => (isValue ? r.kind === 'value' : r.kind === 'dim'));
  if (!pick) { st.toast('Este visual não aceita esse campo', 'error'); return; }
  addFieldToRole(sel.visual.id, pick.role, drag);
}

export function removeFieldFromRole(visualId: string, role: Role, index: number) {
  updateVisual(visualId, (v) => {
    const list = [...(v.fields[role] ?? [])];
    list.splice(index, 1);
    v.fields[role] = list;
    if (role === 'field') v.slicer = undefined;
    if (v.drill) v.drill.path = [];
  });
}

export function deleteVisual(id: string) {
  const st = S();
  st.mutate((p) => { for (const page of p.pages) page.visuals = page.visuals.filter((v) => v.id !== id); });
  if (st.selectedVisualId === id) st.selectVisual(null);
  for (const [pid, cf] of Object.entries(st.crossFilters)) if (cf?.sourceVisualId === id) st.setCrossFilter(pid, null);
}

export function duplicateVisual(id: string) {
  const st = S();
  const nid = uid('v');
  st.mutate((p) => {
    const f = findVisual(p, id);
    if (!f) return;
    const copy: Visual = JSON.parse(JSON.stringify(f.visual));
    copy.id = nid;
    copy.layout = { ...copy.layout, ...nextPosition(f.page, copy.layout.w) };
    f.page.visuals.push(copy);
  });
  st.selectVisual(nid);
}

export function addPage() {
  const id = uid('p');
  const st = S();
  st.mutate((p) => { p.pages.push({ id, name: `Página ${p.pages.length + 1}`, visuals: [], filters: [] }); });
  st.setActivePage(id);
}

export function duplicatePage(pageId: string) {
  const id = uid('p');
  const st = S();
  st.mutate((p) => {
    const src = p.pages.find((x) => x.id === pageId);
    if (!src) return;
    const copy: Page = JSON.parse(JSON.stringify(src));
    copy.id = id;
    copy.name = src.name + ' (cópia)';
    copy.visuals.forEach((v) => { v.id = uid('v'); });
    p.pages.splice(p.pages.indexOf(src) + 1, 0, copy);
  });
  st.setActivePage(id);
}

export function deletePage(pageId: string) {
  const st = S();
  if (st.project.pages.length <= 1) { st.toast('O relatório precisa de ao menos uma página', 'error'); return; }
  const idx = st.project.pages.findIndex((x) => x.id === pageId);
  st.mutate((p) => { p.pages = p.pages.filter((x) => x.id !== pageId); });
  const pages = S().project.pages;
  st.setActivePage(pages[Math.max(0, idx - 1)].id);
}

/** Renomeia uma consulta/tabela e atualiza todas as referências (relacionamentos, medidas, visuais, filtros). */
export function renameTable(oldName: string, newName: string) {
  const st = S();
  if (st.project.queries.some((q) => q.name === newName)) { st.toast('Já existe uma consulta com esse nome', 'error'); return false; }
  st.mutate((p) => {
    const q = p.queries.find((x) => x.name === oldName);
    if (q) q.name = newName;
    for (const r of p.relationships) {
      if (r.fromTable === oldName) r.fromTable = newName;
      if (r.toTable === oldName) r.toTable = newName;
    }
    const esc = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const quotedNew = /^[A-Za-z_][A-Za-z0-9_]*$/.test(newName) ? newName : `'${newName}'`;
    for (const m of p.measures) {
      if (m.table === oldName) m.table = newName;
      m.expression = m.expression
        .replace(new RegExp(`'${esc}'\\s*\\[`, 'g'), `${quotedNew}[`)
        .replace(new RegExp(`(^|[^A-Za-z0-9_'])${esc}\\s*\\[`, 'g'), `$1${quotedNew}[`)
        .replace(new RegExp(`(COUNTROWS|SUMX|AVERAGEX|MINX|MAXX|COUNTX|FILTER)\\s*\\(\\s*'?${esc}'?\\s*([,)])`, 'gi'), `$1(${quotedNew}$2`);
    }
    const fix = (o: any) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(fix); return; }
      if (o.table === oldName) o.table = newName;
      Object.values(o).forEach(fix);
    };
    fix(p.pages);
    fix(p.reportFilters);
    const settings: typeof p.columnSettings = {};
    for (const [k, v] of Object.entries(p.columnSettings)) settings[k.startsWith(oldName + '.') ? newName + k.slice(oldName.length) : k] = v;
    p.columnSettings = settings;
    if (p.modelLayout[oldName]) { p.modelLayout[newName] = p.modelLayout[oldName]; delete p.modelLayout[oldName]; }
  });
  return true;
}

export function deleteQuery(id: string) {
  const st = S();
  const q = st.project.queries.find((x) => x.id === id);
  if (!q) return;
  st.mutate((p) => {
    p.queries = p.queries.filter((x) => x.id !== id);
    p.relationships = p.relationships.filter((r) => r.fromTable !== q.name && r.toTable !== q.name);
    p.measures = p.measures.filter((m) => m.table !== q.name);
  });
}

export function uniqueQueryName(base: string) {
  const names = new Set(S().project.queries.map((q) => q.name));
  let name = base.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_ -]/gu, '_').trim() || 'Tabela';
  if (!names.has(name)) return name;
  let i = 2;
  while (names.has(`${name} (${i})`)) i++;
  return `${name} (${i})`;
}
