import { protocolProblem, resultTemplateId, resultTemplateIds } from '../domain/protocols';
import type { ProtocolField, ProtocolTemplate } from '../domain/types';
import { PROTOCOLS } from './protocols';
import { SERVICES } from './catalog';

const template = (fields: ProtocolField[], extra: Partial<ProtocolTemplate> = {}): ProtocolTemplate => ({
  id: 'thyroid',
  kind: 'uzi',
  name: 'Щитовидная железа',
  sections: [{ title: 'Правая доля', fields }],
  normalConclusion: 'Норма',
  ...extra,
});
const text = (id: string, label = 'Поле'): ProtocolField => ({ id, label, kind: 'text' });

describe('protocol template rules', () => {
  it('every seed template follows the rules; services link only to existing templates', () => {
    for (const t of PROTOCOLS) expect([t.id, protocolProblem(t)]).toEqual([t.id, undefined]);
    expect(new Set(PROTOCOLS.map((t) => t.id)).size).toBe(PROTOCOLS.length);
    const ids = new Set(PROTOCOLS.map((t) => t.id));
    for (const s of SERVICES) for (const id of s.protocolIds ?? []) expect([s.id, ids.has(id)]).toEqual([s.id, true]);
  });

  it('ids: letters, digits, "_" and "-" only — no dot (result keys are `<template>.<field>`)', () => {
    expect(protocolProblem(template([text('a-b_1')], { id: 'x-y_2' }))).toBeUndefined();
    expect(protocolProblem(template([text('f')], { id: 'a.b' }))).toEqual({ path: 'id', reason: 'id' });
    expect(protocolProblem(template([text('f')], { id: '' }))).toEqual({ path: 'id', reason: 'id' });
    for (const id of ['a.b', 'a b', 'a:b', 'ш', '', 'x'.repeat(121)])
      expect(protocolProblem(template([text(id)]))).toEqual({ path: 'sections.0.fields.0.id', reason: 'id', section: 0, field: 0 });
  });

  it('field ids are unique in the whole template, not only in a section', () => {
    expect(protocolProblem(template([text('a'), text('a')]))).toMatchObject({ path: 'sections.0.fields.1.id', reason: 'duplicate' });
    const twoSections = template([], {
      sections: [
        { title: 'A', fields: [text('a')] },
        { title: 'B', fields: [text('b'), text('a')] },
      ],
    });
    expect(protocolProblem(twoSections)).toEqual({ path: 'sections.1.fields.1.id', reason: 'duplicate', section: 1, field: 1 });
  });

  it('names: template, section and field labels are not blank', () => {
    expect(protocolProblem(template([text('a')], { name: '  ' }))).toEqual({ path: 'name', reason: 'empty' });
    expect(protocolProblem(template([], { sections: [{ title: ' ', fields: [] }] }))).toEqual({ path: 'sections.0.title', reason: 'empty', section: 0 });
    expect(protocolProblem(template([text('a', '')]))).toMatchObject({ path: 'sections.0.fields.0.label', reason: 'empty' });
  });

  it('select: at least one option, no blank or repeated option, "normal" is one of the options', () => {
    const select = (options: string[] | undefined, normal?: string): ProtocolField => ({ id: 's', label: 'Выбор', kind: 'select', options, normal });
    expect(protocolProblem(template([select(['да'])]))).toBeUndefined();
    expect(protocolProblem(template([select(['да', 'нет'], 'нет')]))).toBeUndefined();
    for (const options of [undefined, [], ['да', 'да'], ['да', ''], ['  ']])
      expect(protocolProblem(template([select(options)]))).toMatchObject({ path: 'sections.0.fields.0.options', reason: 'options' });
    expect(protocolProblem(template([select(['да', 'нет'], 'может')]))).toMatchObject({ path: 'sections.0.fields.0.normal', reason: 'normal' });
    // options of other kinds are not checked
    expect(protocolProblem(template([{ ...text('t'), options: [] }]))).toBeUndefined();
  });

  it('result keys -> template ids', () => {
    expect(resultTemplateId('thyroid.echo')).toBe('thyroid');
    expect(resultTemplateId('echo')).toBeUndefined();
    expect(resultTemplateId('.echo')).toBeUndefined();
    expect(resultTemplateIds({ protocol: { values: { 'b.x': '1', 'a.y': '2', 'b.z': '3', bad: '4' }, conclusion: '' } })).toEqual(['b', 'a']);
    expect(resultTemplateIds({})).toEqual([]);
  });
});
