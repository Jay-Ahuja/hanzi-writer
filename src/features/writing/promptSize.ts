/**
 * The class that sets a prompt's text size: smaller as it gets longer, so the grid stays on
 * screen. HSK English runs from one word to over 300 characters (呢).
 */
export function promptSize(text: string): string | undefined {
  if (text.length > 120) return "prompt-longest";
  return text.length > 50 ? "prompt-long" : undefined;
}
