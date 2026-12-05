import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readMarkdownFile, writeMarkdownFile, markdownToNotionBlocks, notionBlocksToMarkdown } from './markdown.js';
import { mkdirSync, rmSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';

const TEST_DIR = '/tmp/md-notion-test';

describe('markdown', () => {
  beforeEach(() => {
    if (existsSync(TEST_DIR)) {
      rmSync(TEST_DIR, { recursive: true });
    }
    mkdirSync(TEST_DIR, { recursive: true });
  });

  describe('readMarkdownFile', () => {
    it('should parse front matter and content', () => {
      const content = `---\ntitle: Test Page\nnotionId: abc123\n---\n\n# Hello World\n\nThis is content.`;
      const filePath = join(TEST_DIR, 'test.md');
      writeFileSync(filePath, content);

      const result = readMarkdownFile(filePath);

      expect(result.frontMatter.title).toBe('Test Page');
      expect(result.frontMatter.notionId).toBe('abc123');
      expect(result.content).toBe('# Hello World\n\nThis is content.');
      expect(result.notionId).toBe('abc123');
    });

    it('should handle file without front matter', () => {
      const content = '# Just Content\n\nNo front matter.';
      const filePath = join(TEST_DIR, 'no-fm.md');
      writeFileSync(filePath, content);

      const result = readMarkdownFile(filePath);

      expect(result.frontMatter).toEqual({});
      expect(result.content).toBe(content);
      expect(result.notionId).toBeUndefined();
    });
  });

  describe('writeMarkdownFile', () => {
    it('should write front matter and content', () => {
      const filePath = join(TEST_DIR, 'output.md');
      writeMarkdownFile({
        path: filePath,
        frontMatter: { title: 'Written Page', notionId: 'xyz789' },
        content: '# Written\n\nContent here.',
        notionId: 'xyz789',
      });

      const result = readMarkdownFile(filePath);
      expect(result.frontMatter.title).toBe('Written Page');
      expect(result.frontMatter.notionId).toBe('xyz789');
      expect(result.content).toBe('# Written\n\nContent here.');
    });
  });

  describe('markdownToNotionBlocks', () => {
    it('should convert headings', () => {
      const blocks = markdownToNotionBlocks('# H1\n## H2\n### H3');
      expect(blocks).toHaveLength(3);
      expect(blocks[0]).toEqual({
        object: 'block',
        type: 'heading_1',
        heading_1: { rich_text: [{ type: 'text', text: { content: 'H1' } }] },
      });
      expect(blocks[1]).toEqual({
        object: 'block',
        type: 'heading_2',
        heading_2: { rich_text: [{ type: 'text', text: { content: 'H2' } }] },
      });
      expect(blocks[2]).toEqual({
        object: 'block',
        type: 'heading_3',
        heading_3: { rich_text: [{ type: 'text', text: { content: 'H3' } }] },
      });
    });

    it('should convert paragraphs', () => {
      const blocks = markdownToNotionBlocks('Simple paragraph.');
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toEqual({
        object: 'block',
        type: 'paragraph',
        paragraph: { rich_text: [{ type: 'text', text: { content: 'Simple paragraph.' } }] },
      });
    });

    it('should convert code blocks', () => {
      const blocks = markdownToNotionBlocks('```js\nconsole.log("hi")\n```');
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toEqual({
        object: 'block',
        type: 'code',
        code: {
          rich_text: [{ type: 'text', text: { content: 'console.log("hi")' } }],
          language: 'js',
        },
      });
    });

    it('should convert blockquotes', () => {
      const blocks = markdownToNotionBlocks('> Quoted text');
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toEqual({
        object: 'block',
        type: 'quote',
        quote: { rich_text: [{ type: 'text', text: { content: 'Quoted text' } }] },
      });
    });

    it('should convert lists', () => {
      const blocks = markdownToNotionBlocks('- Item 1\n- Item 2');
      expect(blocks).toHaveLength(2);
      expect(blocks[0]).toEqual({
        object: 'block',
        type: 'bulleted_list_item',
        bulleted_list_item: { rich_text: [{ type: 'text', text: { content: 'Item 1' } }] },
      });
    });

    it('should convert horizontal rules', () => {
      const blocks = markdownToNotionBlocks('---');
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toEqual({
        object: 'block',
        type: 'divider',
        divider: {},
      });
    });
  });

  describe('notionBlocksToMarkdown', () => {
    it('should convert headings back', () => {
      const blocks = [
        { type: 'heading_1', heading_1: { rich_text: [{ text: { content: 'H1' } }] } },
        { type: 'heading_2', heading_2: { rich_text: [{ text: { content: 'H2' } }] } },
        { type: 'heading_3', heading_3: { rich_text: [{ text: { content: 'H3' } }] } },
      ];
      const md = notionBlocksToMarkdown(blocks);
      expect(md).toBe('# H1\n\n## H2\n\n### H3');
    });

    it('should convert paragraphs back', () => {
      const blocks = [{ type: 'paragraph', paragraph: { rich_text: [{ text: { content: 'Para' } }] } }];
      const md = notionBlocksToMarkdown(blocks);
      expect(md).toBe('Para');
    });

    it('should convert code blocks back', () => {
      const blocks = [{ type: 'code', code: { rich_text: [{ text: { content: 'code' } }], language: 'js' } }];
      const md = notionBlocksToMarkdown(blocks);
      expect(md).toBe('```js\ncode\n```');
    });

    it('should convert quotes back', () => {
      const blocks = [{ type: 'quote', quote: { rich_text: [{ text: { content: 'Quote' } }] } }];
      const md = notionBlocksToMarkdown(blocks);
      expect(md).toBe('> Quote');
    });

    it('should convert list items back', () => {
      const blocks = [{ type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ text: { content: 'Item' } }] } }];
      const md = notionBlocksToMarkdown(blocks);
      expect(md).toBe('- Item');
    });

    it('should convert dividers back', () => {
      const blocks = [{ type: 'divider', divider: {} }];
      const md = notionBlocksToMarkdown(blocks);
      expect(md).toBe('---');
    });
  });
});