import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'fs';
import { join, extname, basename, dirname } from 'path';
import matter from 'front-matter';
import { marked } from 'marked';
import type { MarkdownFile, SyncConfig } from './types.js';

interface TokenBase {
  type: string;
}

interface HeadingToken extends TokenBase {
  type: 'heading';
  depth: number;
  text: string;
}

interface ParagraphToken extends TokenBase {
  type: 'paragraph';
  text: string;
}

interface CodeToken extends TokenBase {
  type: 'code';
  text: string;
  lang?: string;
}

interface BlockquoteToken extends TokenBase {
  type: 'blockquote';
  text: string;
}

interface ListToken extends TokenBase {
  type: 'list';
  items: Array<{ text: string }>;
}

interface HrToken extends TokenBase {
  type: 'hr';
}

type Token = HeadingToken | ParagraphToken | CodeToken | BlockquoteToken | ListToken | HrToken | TokenBase;

const matterParse = matter as unknown as (content: string, options?: { allowUnsafe?: boolean }) => { attributes: Record<string, unknown>; body: string };

const DEFAULT_FM_KEYS = {
  id: 'notionId',
  title: 'title',
  createdTime: 'createdTime',
  lastEditedTime: 'lastEditedTime',
  url: 'notionUrl',
};

function stringifyFrontMatter(attributes: Record<string, unknown>, body: string): string {
  const lines = ['---'];
  for (const [key, value] of Object.entries(attributes)) {
    if (typeof value === 'string') {
      lines.push(`${key}: "${value.replace(/"/g, '\\"')}"`);
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      lines.push(`${key}: ${value}`);
    } else if (Array.isArray(value)) {
      lines.push(`${key}: [${value.map(v => `"${v}"`).join(', ')}]`);
    } else if (value === null) {
      lines.push(`${key}: null`);
    } else if (typeof value === 'object') {
      lines.push(`${key}: ${JSON.stringify(value)}`);
    }
  }
  lines.push('---');
  lines.push('');
  lines.push(body);
  return lines.join('\n');
}

export function readMarkdownFile(filePath: string, fmKeys = DEFAULT_FM_KEYS): MarkdownFile {
  const raw = readFileSync(filePath, 'utf-8');
  const parsed = matterParse(raw);
  const { attributes, body } = parsed;

  return {
    path: filePath,
    frontMatter: attributes,
    content: body.trim(),
    notionId: (attributes[fmKeys.id] as string) || undefined,
  };
}

export function readMarkdownDir(dirPath: string, fmKeys = DEFAULT_FM_KEYS): MarkdownFile[] {
  if (!existsSync(dirPath)) {
    mkdirSync(dirPath, { recursive: true });
    return [];
  }

  const files: MarkdownFile[] = [];

  function walk(currentPath: string) {
    const entries = readdirSync(currentPath);
    for (const entry of entries) {
      const fullPath = join(currentPath, entry);
      const stat = statSync(fullPath);
      if (stat.isDirectory()) {
        walk(fullPath);
      } else if (extname(entry) === '.md') {
        files.push(readMarkdownFile(fullPath, fmKeys));
      }
    }
  }

  walk(dirPath);
  return files;
}

export function writeMarkdownFile(file: MarkdownFile, fmKeys = DEFAULT_FM_KEYS): void {
  const dir = dirname(file.path);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const frontMatter = { ...file.frontMatter };
  if (file.notionId) {
    frontMatter[fmKeys.id] = file.notionId;
  }

  const output = stringifyFrontMatter(frontMatter, file.content);
  writeFileSync(file.path, output, 'utf-8');
}

export function markdownToNotionBlocks(markdown: string): unknown[] {
  const tokens = marked.lexer(markdown);
  return tokensToBlocks(tokens);
}

function tokensToBlocks(tokens: Token[]): unknown[] {
  const blocks: unknown[] = [];

  for (const token of tokens) {
    switch (token.type) {
      case 'heading': {
        const h = token as HeadingToken;
        const level = Math.min(h.depth, 3) as 1 | 2 | 3;
        blocks.push({
          object: 'block',
          type: `heading_${level}`,
          [`heading_${level}`]: {
            rich_text: [{ type: 'text', text: { content: h.text } }],
          },
        });
        break;
      }
      case 'paragraph': {
        const p = token as ParagraphToken;
        blocks.push({
          object: 'block',
          type: 'paragraph',
          paragraph: {
            rich_text: [{ type: 'text', text: { content: p.text } }],
          },
        });
        break;
      }
      case 'code': {
        const c = token as CodeToken;
        blocks.push({
          object: 'block',
          type: 'code',
          code: {
            rich_text: [{ type: 'text', text: { content: c.text } }],
            language: c.lang || 'plain text',
          },
        });
        break;
      }
      case 'blockquote': {
        const b = token as BlockquoteToken;
        blocks.push({
          object: 'block',
          type: 'quote',
          quote: {
            rich_text: [{ type: 'text', text: { content: b.text } }],
          },
        });
        break;
      }
      case 'list': {
        const l = token as ListToken;
        const listItems = l.items.map((item: { text: string }) => ({
          object: 'block',
          type: 'bulleted_list_item',
          bulleted_list_item: {
            rich_text: [{ type: 'text', text: { content: item.text } }],
          },
        }));
        blocks.push(...listItems);
        break;
      }
      case 'hr': {
        blocks.push({
          object: 'block',
          type: 'divider',
          divider: {},
        });
        break;
      }
      default:
        // Skip unsupported tokens
        break;
    }
  }

  return blocks;
}

export function notionBlocksToMarkdown(blocks: unknown[]): string {
  return blocks.map(blockToMarkdown).join('\n\n');
}

function blockToMarkdown(block: unknown): string {
  const b = block as Record<string, unknown>;
  const type = b.type as string;

  switch (type) {
    case 'heading_1':
    case 'heading_2':
    case 'heading_3': {
      const level = parseInt(type.split('_')[1] ?? '1', 10);
      const heading = b[type] as Record<string, unknown>;
      const text = (heading.rich_text as Array<{ text: { content: string } }>)
        .map(rt => rt.text.content)
        .join('');
      return `#${'#'.repeat(level - 1)} ${text}`;
    }
    case 'paragraph': {
      const para = b.paragraph as Record<string, unknown>;
      const text = (para.rich_text as Array<{ text: { content: string } }>)
        .map(rt => rt.text.content)
        .join('');
      return text;
    }
    case 'code': {
      const code = b.code as Record<string, unknown>;
      const text = (code.rich_text as Array<{ text: { content: string } }>)
        .map(rt => rt.text.content)
        .join('');
      const lang = code.language as string || '';
      return '```' + lang + '\n' + text + '\n```';
    }
    case 'quote': {
      const quote = b.quote as Record<string, unknown>;
      const text = (quote.rich_text as Array<{ text: { content: string } }>)
        .map(rt => rt.text.content)
        .join('');
      return '> ' + text;
    }
    case 'bulleted_list_item': {
      const item = b.bulleted_list_item as Record<string, unknown>;
      const text = (item.rich_text as Array<{ text: { content: string } }>)
        .map(rt => rt.text.content)
        .join('');
      return '- ' + text;
    }
    case 'divider':
      return '---';
    default:
      return '';
  }
}