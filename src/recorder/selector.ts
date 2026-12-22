const TEST_ID_ATTRIBUTES = ["data-testid", "data-test-id", "data-test", "data-cy", "data-qa"];
const GENERATED_ID = /\d{4,}|^[:«_]|^(?:radix|headlessui|mui|react)-/i;
const SHADOW_SEPARATOR = " >>> ";

export function testId(element: Element): string | null {
  for (const attribute of TEST_ID_ATTRIBUTES) {
    const value = element.getAttribute(attribute);
    if (value) return value;
  }
  return null;
}

const attributeSelector = (attribute: string, value: string) =>
  `[${attribute}="${CSS.escape(value)}"]`;

function stableSelectors(element: Element): string[] {
  const tag = CSS.escape(element.localName);
  const name = element.getAttribute("name");
  return [
    ...(element.id && !GENERATED_ID.test(element.id) ? [`#${CSS.escape(element.id)}`] : []),
    ...TEST_ID_ATTRIBUTES.flatMap((attribute) => {
      const value = element.getAttribute(attribute);
      return value ? [attributeSelector(attribute, value)] : [];
    }),
    ...(name ? [tag + attributeSelector("name", name)] : []),
  ];
}

function positionSelector(element: Element): string {
  const tag = CSS.escape(element.localName);
  const siblings = [...(element.parentNode?.children ?? [])].filter(
    ({ localName }) => localName === element.localName,
  );
  if (siblings.length < 2) return tag;
  return `${tag}:nth-of-type(${String(siblings.indexOf(element) + 1)})`;
}

function selectorWithin(root: ParentNode, element: Element): string {
  const isUnique = (selector: string) => root.querySelectorAll(selector).length === 1;
  let path = "";
  for (let current: Element | null = element; current; current = current.parentElement) {
    const suffix = path && ` > ${path}`;
    const stable = stableSelectors(current).find((selector) => isUnique(selector + suffix));
    if (stable) return stable + suffix;
    path = positionSelector(current) + suffix;
    if (isUnique(path)) return path;
  }
  return path;
}

export function selectorFor(element: Element): string {
  const root = element.getRootNode();
  if (root instanceof ShadowRoot) {
    return selectorFor(root.host) + SHADOW_SEPARATOR + selectorWithin(root, element);
  }
  return selectorWithin(element.ownerDocument, element);
}
