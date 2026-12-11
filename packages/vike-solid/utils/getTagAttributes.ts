export { getTagAttributes };
export type { TagAttributes };

type TagAttributes = Record<string, string | number | boolean | undefined | null>;

// Solid escapes the values
function getTagAttributes(tagAttributes: TagAttributes): Record<string, string> {
  return Object.fromEntries(
    Object.entries(tagAttributes)
      .filter(([_key, value]) => value !== false && value !== null && value !== undefined)
      .map(([key, value]) => [ensureIsValidAttributeName(key), String(value)]),
  );
}

function ensureIsValidAttributeName(str: string): string {
  if (/^[a-z][a-z0-9\-]*$/i.test(str) && !str.endsWith("-")) return str;
  throw new Error(`Invalid HTML tag attribute name ${JSON.stringify(str)}`);
}
