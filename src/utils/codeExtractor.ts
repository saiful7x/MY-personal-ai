import type { GeneratedFile } from '../types/studio';

export function extractGeneratedFiles(markdown: string): GeneratedFile[] {
  const files: GeneratedFile[] = [];
  const seen = new Set<string>();
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;

  let match: RegExpExecArray | null;
  let fallbackIndex = 1;

  while ((match = fenceRegex.exec(markdown)) !== null) {
    const lang = (match[1] || 'txt').toLowerCase();
    const rawBody = match[2];
    const lines = rawBody.split('\n');
    const firstLine = (lines[0] || '').trim();

    let filePath = '';
    const fileCommentMatch = firstLine.match(
      /^(?:\/\/|#|<!--|\/\*)\s*file:\s*([^\s*>-]+(?:\s+[^\s*>-]+)*?)(?:\s*-->|\s*\*\/)?$/i
    );

    let cleanContent = rawBody;
    if (fileCommentMatch) {
      filePath = fileCommentMatch[1].trim().replace(/^\/+/, '');
      cleanContent = lines.slice(1).join('\n');
    } else if (lang === 'html' && /<html|<!doctype/i.test(rawBody)) {
      filePath = 'index.html';
    } else if (lang === 'css') {
      filePath = 'styles.css';
    } else if (lang === 'js' || lang === 'javascript') {
      filePath = 'app.js';
    } else if (lang === 'tsx' || lang === 'jsx') {
      filePath = `App.${lang}`;
    } else if (lang === 'json') {
      filePath = `data_${fallbackIndex}.json`;
      fallbackIndex += 1;
    } else if (lang === 'py' || lang === 'python') {
      filePath = `main_${fallbackIndex}.py`;
      fallbackIndex += 1;
    } else {
      filePath = `snippet_${fallbackIndex}.${lang || 'txt'}`;
      fallbackIndex += 1;
    }

    if (seen.has(filePath)) {
      const extIdx = filePath.lastIndexOf('.');
      if (extIdx > 0) {
        filePath = `${filePath.slice(0, extIdx)}_${fallbackIndex}${filePath.slice(extIdx)}`;
      } else {
        filePath = `${filePath}_${fallbackIndex}`;
      }
      fallbackIndex += 1;
    }

    seen.add(filePath);
    files.push({
      path: filePath,
      language: lang,
      content: cleanContent.trim(),
    });
  }

  return files;
}

export function buildPreviewHtml(files: GeneratedFile[]): string | null {
  const htmlFile =
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('.html')) ||
    files.find((f) => f.language === 'html');

  if (!htmlFile) return null;

  let html = htmlFile.content;
  const cssFiles = files.filter((f) => f.path.endsWith('.css') || f.language === 'css');
  const jsFiles = files.filter(
    (f) => f.path.endsWith('.js') || f.language === 'js' || f.language === 'javascript'
  );

  if (cssFiles.length > 0) {
    const cssTag = `<style>\n${cssFiles.map((c) => c.content).join('\n')}\n</style>`;
    if (html.includes('</head>')) {
      html = html.replace('</head>', `${cssTag}\n</head>`);
    } else {
      html = `${cssTag}\n${html}`;
    }
  }

  if (jsFiles.length > 0) {
    const jsTag = `<script>\n${jsFiles.map((j) => j.content).join('\n')}\n</script>`;
    if (html.includes('</body>')) {
      html = html.replace('</body>', `${jsTag}\n</body>`);
    } else {
      html = `${html}\n${jsTag}`;
    }
  }

  return html;
}
