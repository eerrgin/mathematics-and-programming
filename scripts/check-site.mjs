#!/usr/bin/env node
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { dirname, join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

function walk(dir, output = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if ([".git", ".github", "node_modules"].includes(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, output);
    else if (entry.isFile() && /\.html?$/i.test(entry.name)) output.push(full);
  }
  return output;
}

for (const file of walk(root)) {
  const rel = relative(root, file);
  const html = readFileSync(file, "utf8");
  const fail = (message) => errors.push(`${rel}: ${message}`);
  if (!/<!doctype html>/i.test(html)) fail("HTML5 doctype missing");
  if (!/<html\b[^>]*\blang=/i.test(html)) fail("document language missing");
  if (!/<meta\b[^>]*name=["']viewport["']/i.test(html)) fail("viewport meta missing");
  if (!/<meta\b[^>]*name=["']description["']/i.test(html)) fail("description meta missing");
  if (!/<title>[^<]+<\/title>/i.test(html)) fail("page title missing");

  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/gi)].map((m) => m[1]);
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) fail(`duplicate id: ${id}`);
    seen.add(id);
  }

  for (const match of html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) {
    const ref = match[1].trim();
    if (!ref || /^(?:https?:|mailto:|tel:|data:|javascript:|blob:|\/\/)/i.test(ref)) continue;
    if (ref.startsWith("#")) {
      if (ref.length > 1 && !seen.has(decodeURIComponent(ref.slice(1)))) fail(`missing anchor: ${ref}`);
      continue;
    }
    const clean = ref.split(/[?#]/, 1)[0];
    let decoded = clean;
    try { decoded = decodeURIComponent(clean); } catch {}
    let target = decoded.startsWith("/")
      ? join(root, decoded.replace(/^\/+/, ""))
      : resolve(dirname(file), decoded);
    if (decoded.endsWith("/")) target = join(target, "index.html");
    if (!existsSync(target)) fail(`broken local reference: ${ref}`);
    else if (statSync(target).isDirectory() && !existsSync(join(target, "index.html"))) {
      fail(`directory link has no index.html: ${ref}`);
    }
  }

  for (const image of html.matchAll(/<img\b[^>]*>/gi)) {
    if (!/\balt\s*=/i.test(image[0])) fail("image is missing alt text");
  }
}

const homepage = readFileSync(join(root, "index.html"), "utf8");
if (!/@media\s*\(max-width:/i.test(homepage)) errors.push("index.html: responsive breakpoint missing");
if (!/@media\s*\(prefers-reduced-motion:\s*reduce\)/i.test(homepage)) {
  errors.push("index.html: reduced-motion support missing");
}
if (!homepage.includes('id="lang"') || !homepage.includes("data-tr") || !homepage.includes("data-en")) {
  errors.push("index.html: Turkish/English language switch contract is incomplete");
}

if (errors.length) {
  console.error("Site checks failed:\n" + errors.map((item) => " - " + item).join("\n"));
  process.exit(1);
}
console.log("Site checks passed: HTML structure, local references, accessibility basics, responsive layout and bilingual controls.");
