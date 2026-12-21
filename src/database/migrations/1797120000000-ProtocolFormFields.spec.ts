import type { ProtocolSection, ProtocolTemplate } from '../../domain/types';
import { PROTOCOLS } from '../../seed/protocols';
import { ADDED, addFormFields, fixNorms, NORM_FIXES } from './1797120000000-ProtocolFormFields';

/** Migratsiyadan oldingi holat: seed'dan shu migratsiyada qo'shilganlar olib tashlanadi, eski me'yor qaytariladi. */
function before(t: ProtocolTemplate): ProtocolSection[] {
  const added = ADDED[t.id] ?? { fields: [] };
  const sections = structuredClone(t.sections)
    .filter((s) => !(added.sections ?? []).includes(s.title))
    .map((s) => ({ ...s, fields: s.fields.filter((f) => !added.fields.includes(f.id)) }));
  for (const fix of NORM_FIXES.filter((x) => x.template === t.id))
    for (const s of sections) for (const f of s.fields) if (f.id === fix.field) f.norm = fix.from;
  return sections;
}

const migrate = (sections: ProtocolSection[], t: ProtocolTemplate) => [ADDED[t.id] ? addFormFields(sections, t, ADDED[t.id]) : false, fixNorms(sections, t)].some(Boolean);

describe('ProtocolFormFields migration', () => {
  it('every listed field and section exists in the seed template', () => {
    for (const [id, added] of Object.entries(ADDED)) {
      const t = PROTOCOLS.find((x) => x.id === id);
      expect([id, !!t]).toEqual([id, true]);
      const ids = new Set(t!.sections.flatMap((s) => s.fields.map((f) => f.id)));
      for (const f of added.fields) expect([id, f, ids.has(f)]).toEqual([id, f, true]);
      for (const title of added.sections ?? []) expect([id, title, t!.sections.some((s) => s.title === title)]).toEqual([id, title, true]);
    }
  });

  it('turns every old template into the new seed template (same fields, same order)', () => {
    for (const t of PROTOCOLS) {
      const sections = before(t);
      migrate(sections, t);
      expect([t.id, sections]).toEqual([t.id, t.sections]);
    }
  });

  it('a second run changes nothing', () => {
    for (const t of PROTOCOLS) {
      const sections = structuredClone(t.sections);
      expect([t.id, migrate(sections, t)]).toEqual([t.id, false]);
      expect(sections).toEqual(t.sections);
    }
  });

  it('keeps admin edits: renamed section, deleted field, own norm', () => {
    const t = PROTOCOLS.find((x) => x.id === 'kidneys')!;
    const sections = before(t);
    sections[0].title = 'Почка правая';
    sections[1].fields = sections[1].fields.filter((f) => f.id !== 'l_mob');
    sections[1].fields.find((f) => f.id === 'l_topo')!.norm = 'своя норма';

    expect(migrate(sections, t)).toBe(true);
    expect(sections[0].title).toBe('Почка правая');
    expect(sections[0].fields.map((f) => f.id)).toEqual(t.sections[0].fields.map((f) => f.id));
    expect(sections[1].fields.map((f) => f.id)).toEqual(t.sections[1].fields.map((f) => f.id).filter((id) => id !== 'l_mob'));
    expect(sections[1].fields.find((f) => f.id === 'l_topo')!.norm).toBe('своя норма');
  });

  it('new sections go after their seed neighbour; a section the admin already has is not added twice', () => {
    const t = PROTOCOLS.find((x) => x.id === 'prostate')!;
    const sections = before(t);
    migrate(sections, t);
    expect(sections.map((s) => s.title)).toEqual(t.sections.map((s) => s.title));

    const thyroid = PROTOCOLS.find((x) => x.id === 'thyroid')!;
    const old = before(thyroid);
    old.unshift({ title: 'Антропометрия', fields: [{ id: 'own', label: 'Своё поле', kind: 'text' }] });
    migrate(old, thyroid);
    expect(old.filter((s) => s.title === 'Антропометрия')).toEqual([{ title: 'Антропометрия', fields: [{ id: 'own', label: 'Своё поле', kind: 'text' }] }]);
  });
});
