import { splitText } from './chunk.js';
import { NOTES, SUMMARY, asDocument } from './prompts.js';

async function collect(stream) {
  let text = '';
  for await (const part of stream) text += part;
  return text.trim();
}

export async function* summarise({ provider, name, text, signal, onProgress }) {
  const size = provider.contextChars - 2000;
  let material = text;
  let reduced = false;
  while (material.length > size) {
    const parts = splitText(material, size);
    const notes = [];
    for (const [i, part] of parts.entries()) {
      onProgress({ step: i + 1, total: parts.length });
      notes.push(await collect(provider.stream({
        system: NOTES, signal,
        messages: [{ role: 'user', content: `${asDocument(`${name}, part ${i + 1} of ${parts.length}`, part)}\n\nWrite the notes for this part.` }]
      })));
    }
    const next = notes.join('\n\n');
    if (next.length >= material.length) throw new Error('Notes did not get shorter');
    material = next;
    reduced = true;
  }
  const task = reduced ? 'These are notes from every part of the document, in order. Write one summary of the whole document.' : 'Summarise this document.';
  return yield* provider.stream({ system: SUMMARY, signal, messages: [{ role: 'user', content: `${asDocument(name, material)}\n\n${task}` }] });
}
