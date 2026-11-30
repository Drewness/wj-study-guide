import library from "../content/library.json" with { type: "json" };

const pdfs = import.meta.glob("../docs/*.pdf", { eager: true, query: "?url", import: "default" });
export const contentDocuments = library.documents;

export function getSourceUrl(id = "guide") {
  const document = contentDocuments.find((source) => source.id === id);
  const url = document && pdfs[`../docs/${document.file}`];
  if (!url) throw new Error(`Missing source PDF: ${id}`);
  return url;
}