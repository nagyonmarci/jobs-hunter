import { marked } from "marked";
import puppeteer from "puppeteer";

export async function renderCvPdf(markdown: string): Promise<Uint8Array> {
  const html = await marked.parse(markdown);
  const browser = await puppeteer.launch({
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
    headless: true
  });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setContent(
      `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
  <title>CV</title>
  <style>
    body { font: 11pt/1.5 Arial, sans-serif; color: #222; overflow-wrap: anywhere; }
    h1, h2, h3 { line-height: 1.2; break-after: avoid; }
    h1 { font-size: 24pt; }
    h2 { font-size: 15pt; border-bottom: 1px solid #ddd; padding-bottom: 4pt; }
    a { color: inherit; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #ddd; padding: 4pt; text-align: left; }
    pre { white-space: pre-wrap; }
    img { max-width: 100%; }
  </style>
</head>
<body>${html}</body>
</html>`,
      { waitUntil: "load" }
    );
    return await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "20mm", right: "20mm", bottom: "20mm", left: "20mm" }
    });
  } finally {
    await browser.close();
  }
}
