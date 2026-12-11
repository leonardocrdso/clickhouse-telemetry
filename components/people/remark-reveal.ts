type MarkdownNode = {
  type: string;
  value?: string;
  children?: MarkdownNode[];
};

const REVEALED_TYPES = new Set(["text", "inlineCode", "code"]);

const revealTree = (node: MarkdownNode, reveal: (text: string) => string) => {
  if (typeof node.value === "string" && REVEALED_TYPES.has(node.type))
    node.value = reveal(node.value);
  node.children?.forEach((child) => revealTree(child, reveal));
};

export const remarkReveal =
  (reveal: (text: string) => string) => () => (tree: MarkdownNode) =>
    revealTree(tree, reveal);
