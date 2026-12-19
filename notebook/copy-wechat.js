'use strict';

const button = document.querySelector('[data-copy-wechat]');
const article = document.querySelector('[data-copy-source]');
const status = document.querySelector('[data-copy-status]');
const maxInlineImageSize = 2 * 1024 * 1024;
const success = '正文已复制，可以粘贴到公众号正文。';

const styles = {
  p: 'margin:0 0 1em',
  'h1, h2': 'margin:1.5em 0 .65em;color:#2d4328;font-size:20px;font-weight:700;line-height:1.45',
  'h3, h4, h5, h6': 'margin:1.3em 0 .55em;color:#2d4328;font-size:17px;font-weight:700;line-height:1.45',
  'ul, ol': 'margin:0 0 1em;padding-left:1.5em',
  li: 'margin:.25em 0',
  a: 'color:#35543c;text-decoration:underline',
  blockquote: 'margin:1em 0;padding:.6em .9em;border-left:3px solid #788e6c;background:#f0f2eb',
  'blockquote p:last-child': 'margin-bottom:0',
  img: 'display:block;max-width:100%;height:auto;margin:1em auto',
  table: 'width:100%;border-collapse:collapse;margin:1em 0;font-size:13px;line-height:1.55',
  'th, td': 'padding:5px;border:1px solid #d4dbcd;overflow-wrap:anywhere',
  th: 'background:#ebefe5;font-weight:700',
  code: 'font-family:monospace;background:#f0f2eb',
  pre: 'margin:1em 0;padding:.65em;background:#f0f2eb;white-space:pre-wrap;overflow-wrap:anywhere',
  hr: 'border:0;border-top:1px solid #d4dbcd;margin:1.5em 0'
};

function resolveUrl(value, base) {
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
}

function prepareArticle() {
  const template = document.createElement('template');
  template.innerHTML = `<section style="color:#25291e;font-size:16px;line-height:1.8">${article.innerHTML}</section>`;
  const body = template.content.firstElementChild;
  body.querySelectorAll('.headerlink').forEach(link => link.remove());

  for (const [selector, rules] of Object.entries(styles)) {
    for (const element of body.querySelectorAll(selector)) {
      element.style.cssText += `;${rules}`;
    }
  }

  for (const link of body.querySelectorAll('a[href]')) {
    const url = resolveUrl(link.getAttribute('href'), article.dataset.copySource);
    if (url) link.href = url.href;
  }

  const images = [];
  for (const image of body.querySelectorAll('img[src]')) {
    const src = image.getAttribute('src');
    const publicUrl = resolveUrl(src, article.dataset.copySource);
    const source = resolveUrl(src, document.baseURI);
    image.removeAttribute('loading');
    image.removeAttribute('srcset');
    image.removeAttribute('sizes');
    if (publicUrl) image.src = publicUrl.href;
    if (source) images.push({ image, source });
  }
  return { body, images };
}

async function inlineImage({ image, source }, signal) {
  if (source.origin !== location.origin || !/^https?:$/.test(source.protocol)) return;

  try {
    const response = await fetch(source, { signal, redirect: 'error' });
    if (!response.ok || Number(response.headers.get('Content-Length')) > maxInlineImageSize) return;
    const blob = await response.blob();
    if (blob.size > maxInlineImageSize || !/^image\/(png|jpeg|gif|webp)$/.test(blob.type)) return;

    await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => {
        image.src = reader.result;
        resolve();
      };
      reader.onerror = resolve;
      reader.readAsDataURL(blob);
    });
  } catch {
    // Keep the public image URL if the browser cannot fetch a copy.
  }
}

function clipboardHtml(body) {
  return `<html><body><!--StartFragment-->${body.outerHTML}<!--EndFragment--></body></html>`;
}

async function imagesAsClipboardHtml({ body, images }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    await Promise.all(images.map(image => inlineImage(image, controller.signal)));
  } finally {
    clearTimeout(timeout);
  }
  return new Blob([clipboardHtml(body)], { type: 'text/html' });
}

function copyWithEvent(html, text) {
  let transferred = false;
  function transfer(event) {
    if (!event.clipboardData) return;
    event.clipboardData.setData('text/html', html);
    event.clipboardData.setData('text/plain', text);
    event.preventDefault();
    transferred = true;
  }

  document.addEventListener('copy', transfer);
  try {
    return document.execCommand('copy') && transferred;
  } catch {
    return false;
  } finally {
    document.removeEventListener('copy', transfer);
  }
}

button.hidden = false;
button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = '正在复制正文…';
  const plain = article.innerText.trim();

  try {
    const prepared = prepareArticle();
    const fallbackHtml = clipboardHtml(prepared.body);
    if (navigator.clipboard?.write && typeof ClipboardItem === 'function') {
      try {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': imagesAsClipboardHtml(prepared),
          'text/plain': new Blob([plain], { type: 'text/plain' })
        })]);
        status.textContent = success;
        return;
      } catch {
        // Older or restricted browsers may still allow a copy event.
      }
    }

    if (copyWithEvent(fallbackHtml, plain)) {
      status.textContent = success;
      return;
    }

    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(article);
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = '已选中正文，请按 Ctrl+C 或 ⌘C 复制。';
  } catch {
    status.textContent = '复制失败，请选中文章正文手动复制。';
  } finally {
    button.disabled = false;
  }
});
