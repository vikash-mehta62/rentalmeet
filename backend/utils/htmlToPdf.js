const puppeteer = require('puppeteer');

let browserPromise = null;

async function getBrowser() {
  if (browserPromise) {
    try {
      const b = await browserPromise;
      if (b && b.connected) return b;
    } catch {
      browserPromise = null;
    }
  }
  browserPromise = puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu'
    ]
  });
  return browserPromise;
}

/**
 * Renders a complete HTML document string into an A4 PDF Buffer.
 */
async function renderHtmlToPdfBuffer(html, { landscape = false, margin = { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' } } = {}) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 20000 });
    const pdfUint8 = await page.pdf({
      format: 'A4',
      landscape,
      printBackground: true,
      margin
    });
    return Buffer.from(pdfUint8);
  } finally {
    await page.close().catch(() => {});
  }
}

module.exports = {
  renderHtmlToPdfBuffer
};
