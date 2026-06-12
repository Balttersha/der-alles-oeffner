// Reine Datei-Parser/Helfer fuer den Hauptprozess - testbar mit Node.
const path = require('path');

function extOf(p) {
  const base = path.basename(p).toLowerCase();
  const i = base.lastIndexOf('.');
  return i >= 0 ? base.slice(i + 1) : '';
}

function mimeForImage(ext) {
  const map = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml'
  };
  return map[ext] || 'application/octet-stream';
}

function mimeForMedia(ext) {
  const map = {
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg',
    m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac',
    mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime', m4v: 'video/mp4'
  };
  return map[ext] || 'application/octet-stream';
}

// Grobe Heuristik: enthaelt der Anfang ein Null-Byte, ist es vermutlich binaer.
function looksBinary(buffer) {
  const n = Math.min(buffer.length, 8000);
  for (let i = 0; i < n; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

// RTF grob zu Text (entfernt Steuerworte und Gruppen).
function rtfToText(rtf) {
  let s = rtf.replace(/\\par[d]?/g, '\n').replace(/\\tab/g, '\t');
  s = s.replace(/\\'[0-9a-fA-F]{2}/g, ' ');
  s = s.replace(/\\[a-zA-Z]+-?\d* ?/g, '');
  s = s.replace(/[{}]/g, '');
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

// XML-Tags entfernen; bestimmte Tags werden zu Zeilenumbruechen.
function xmlToText(xml, breakTags) {
  let s = xml;
  (breakTags || []).forEach((t) => { s = s.replace(new RegExp('</' + t + '>', 'g'), '\n'); });
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function odtToText(buffer) {
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const f = zip.file('content.xml');
  if (!f) return '(kein Textinhalt gefunden)';
  const xml = await f.async('string');
  return xmlToText(xml, ['text:p', 'text:h', 'table:table-row']) || '(kein Textinhalt gefunden)';
}

async function pptxToText(buffer) {
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
  const parts = [];
  for (let i = 0; i < slides.length; i++) {
    const xml = await zip.file(slides[i]).async('string');
    const texts = (xml.match(/<a:t>([\s\S]*?)<\/a:t>/g) || []).map((m) => m.replace(/<\/?a:t>/g, ''));
    parts.push(`=== Folie ${i + 1} ===\n` + texts.join('\n'));
  }
  return parts.join('\n\n') || '(keine Textinhalte gefunden)';
}

async function listArchive(buffer) {
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const entries = [];
  zip.forEach((relPath, file) => {
    if (!file.dir) {
      entries.push({ name: relPath, size: (file._data && file._data.uncompressedSize) || 0 });
    }
  });
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = {
  extOf, mimeForImage, mimeForMedia, looksBinary,
  rtfToText, xmlToText, odtToText, pptxToText, listArchive
};
