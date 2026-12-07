// Cleans free text before it is sent to the AI or stored: removes control and invisible
// characters, collapses spaces and cuts the length.
export function cleanLabel(input, maxLength) {
  return String(input ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
    .trim();
}

// Things that never belong in a food name: links, markup, code or JSON fragments.
export function looksSuspicious(text) {
  return /https?:|www\.|[<>{}[\]`\\]|\bjavascript:/i.test(text);
}

export function hasLetters(text) {
  return /\p{L}/u.test(text);
}
