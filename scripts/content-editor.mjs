import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile, mkdir, rename, unlink, mkdtemp, rm, access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL, fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "vite";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { validateLibrary } from "../tools/content-model.js";

const execute = promisify(execFile);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (response, status, value) => {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  response.end(JSON.stringify(value));
};

async function body(request, limit = 8 * 1024 * 1024) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > limit) throw new Error("Upload exceeds the size limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function createContentApi(root) {
  const libraryPath = join(root, "content", "library.json");
  const pending = new Map();
  let saving = false;
  async function snapshot() {
    const bytes = await readFile(libraryPath);
    return { library: JSON.parse(bytes), revision: digest(bytes), bytes };
  }
  async function validate(library) {
    const errors = validateLibrary(library);
    if (errors.length) return errors;
    const missing = await Promise.all(library.documents.map(async (document) => {
      if (pending.has(document.file)) return null;
      try { await access(join(root, "docs", document.file)); return null; }
      catch { return `Missing PDF: ${document.file}`; }
    }));
    errors.push(...missing.filter(Boolean));
    return errors;
  }
  async function stagePdf(request, url) {
    const original = url.searchParams.get("name") ?? "document.pdf";
    if (!/^[a-z0-9][a-z0-9._ -]*\.pdf$/i.test(original)) throw new Error("Use a PDF filename containing letters, numbers, spaces, dots or dashes");
    if (pending.size >= 12) throw new Error("Save staged PDFs or restart the editor before uploading more");
    const bytes = await body(request, 40 * 1024 * 1024);
    if (!bytes.subarray(0, 1024).toString("latin1").includes("%PDF-")) throw new Error("The upload is not a PDF");
    const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false });
    try {
      const pdf = await task.promise;
      if (pdf.numPages > 500) throw new Error("PDFs are limited to 500 pages");
      const pages = [];
      async function extractNext(number) {
        const page = await pdf.getPage(number);
        const content = await page.getTextContent();
        const text = content.items.map((item) => `${item.str ?? ""}${item.hasEOL ? "\n" : " "}`).join("").trim();
        pages.push({ number, text, needsOcr: text.length < 20 });
        if (number < pdf.numPages) await extractNext(number + 1);
      }
      await extractNext(1);
      const file = `${original.slice(0, -4)}-${digest(bytes).slice(0, 12)}.pdf`;
      pending.set(file, bytes);
      return { file, pageCount: pdf.numPages, pages };
    } finally { await task.destroy(); }
  }
  async function ocrPage({ file, page: pageNumber }) {
    const bytes = pending.get(file);
    if (!bytes || !Number.isInteger(pageNumber) || pageNumber < 1) throw new Error("Select a page from a staged PDF");
    const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false });
    const directory = await mkdtemp(join(tmpdir(), "wj-content-ocr-"));
    try {
      const pdf = await task.promise;
      if (pageNumber > pdf.numPages) throw new Error("Invalid page");
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 2 });
      if (viewport.width * viewport.height > 25000000) throw new Error("Page dimensions are too large for OCR");
      const canvas = pdf.canvasFactory.create(viewport.width, viewport.height);
      try {
        await page.render({ canvasContext: canvas.context, viewport }).promise;
        const image = join(directory, "page.png");
        await writeFile(image, canvas.canvas.toBuffer("image/png"));
        const result = await execute(process.env.TESSERACT_PATH || "tesseract", [image, "stdout", "--psm", "3"], { timeout: 90000, maxBuffer: 8 * 1024 * 1024 });
        return { text: result.stdout.trim() };
      } finally { pdf.canvasFactory.destroy(canvas); }
    } catch (error) {
      if (error.code === "ENOENT") throw new Error("Install Tesseract or set TESSERACT_PATH to use OCR");
      throw error;
    } finally { await task.destroy(); await rm(directory, { recursive: true, force: true }); }
  }
  async function save(payload, response) {
    if (saving) return json(response, 409, { error: "A save is already in progress" });
    saving = true;
    let temporary;
    try {
      const current = await snapshot();
      if (payload.revision !== current.revision) return json(response, 409, { error: "Content changed on disk. Export your draft, then reload before saving." });
      const errors = await validate(payload.library);
      if (errors.length) return json(response, 422, { errors });
      const history = join(root, "content", ".history");
      await mkdir(history, { recursive: true });
      await writeFile(join(history, `${Date.now()}-${current.revision.slice(0, 12)}.json`), current.bytes, { flag: "wx" });
      await Promise.all(payload.library.documents.map(async (document) => {
        const bytes = pending.get(document.file);
        if (!bytes) return;
        try { await writeFile(join(root, "docs", document.file), bytes, { flag: "wx" }); }
        catch (error) {
          if (error.code !== "EEXIST" || digest(await readFile(join(root, "docs", document.file))) !== digest(bytes)) throw error;
        }
      }));
      temporary = join(root, "content", `.library-${randomUUID()}.tmp`);
      await writeFile(temporary, JSON.stringify(payload.library, null, 2) + "\n", { flag: "wx" });
      await rename(temporary, libraryPath);
      temporary = undefined;
      const next = await snapshot();
      return json(response, 200, { revision: next.revision, library: next.library });
    } finally {
      saving = false;
      if (temporary) await unlink(temporary).catch(() => {});
    }
  }
  return async (request, response, next) => {
    const url = new URL(request.url, "http://localhost");
    if (!url.pathname.startsWith("/__content/")) return next();
    const host = request.headers.host ?? "";
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host) || (request.headers.origin && request.headers.origin !== `http://${host}`) || request.headers["sec-fetch-site"] === "cross-site") {
      return json(response, 403, { error: "Content editing is restricted to this local origin" });
    }
    try {
      if (request.method === "GET" && url.pathname === "/__content/library") {
        const current = await snapshot();
        return json(response, 200, { library: current.library, revision: current.revision });
      }
      if (request.method !== "POST") return json(response, 405, { error: "Method not allowed" });
      if (url.pathname === "/__content/pdf") return json(response, 200, await stagePdf(request, url));
      if (!request.headers["content-type"]?.startsWith("application/json")) return json(response, 415, { error: "JSON is required" });
      const payload = JSON.parse((await body(request)).toString("utf8"));
      if (url.pathname === "/__content/save") return await save(payload, response);
      if (url.pathname === "/__content/validate") return json(response, 200, { errors: await validate(payload.library) });
      if (url.pathname === "/__content/ocr") return json(response, 200, await ocrPage(payload));
      return json(response, 404, { error: "Unknown editor endpoint" });
    } catch (error) {
      return json(response, 400, { error: error.message });
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const server = await createServer({
    root,
    server: { host: "127.0.0.1", port: 5174, strictPort: false, allowedHosts: ["localhost"] },
    plugins: [{ name: "local-content-editor", configureServer(vite) {
      vite.middlewares.use(createContentApi(root));
      vite.middlewares.use((request, response, next) => {
        if (request.url !== "/") return next();
        response.writeHead(302, { Location: "/tools/content-editor/index.html" });
        response.end();
      });
    } }],
  });
  await server.listen();
  server.printUrls();
  console.log("Local Content Manager: /tools/content-editor/index.html");
}