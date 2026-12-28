// Presentation only — never use these labels as entity references for tools or authorization.
const refPattern =
  /\btemplate:([a-z0-9._-]+)\/([a-z0-9_-](?:[a-z0-9._-]*[a-z0-9_-])?)/gi;
export function cleanTemplateRefs(text: string): string {
  return text.replace(refPattern, (_match, namespace: string, name: string) =>
    namespace.toLowerCase() === 'default' ? name : `${namespace}/${name}`,
  );
}
const normalize = (s: string) =>
  s.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
export function cleanTableHeading(raw: string): string {
  const s = raw.trim();
  const unbold =
    s.startsWith('**') && s.endsWith('**') ? s.slice(2, -2).trim() : s;
  const duplicate =
    /^`?(template:([a-z0-9._-]+)\/([a-z0-9._-]+))`?\s+[–—-]\s+(.+)$/i.exec(
      unbold,
    );
  if (duplicate) {
    const [, , namespace, name, title] = duplicate;
    const a = normalize(title.replace(/\*\*/g, ''));
    const b = normalize(name);
    if (
      namespace.toLowerCase() === 'default' &&
      (a === b || a.startsWith(`${b} `))
    )
      return title;
  }
  return cleanTemplateRefs(s);
}
export function templateCardTitle(item: {
  ref: string;
  title: string;
}): string {
  const title = cleanTableHeading(item.title?.trim() || item.ref);
  const namespace = /^template:([^/]+)\//i.exec(item.ref)?.[1];
  // Keep non-default namespaces visible, even when the human title is identical.
  if (
    namespace &&
    namespace.toLowerCase() !== 'default' &&
    !title.toLowerCase().startsWith(`${namespace.toLowerCase()}/`)
  )
    return `${namespace}/${title}`;
  return title;
}
