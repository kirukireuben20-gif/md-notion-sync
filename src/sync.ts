import { NotionSync } from './notion.js';
import { readMarkdownDir, readMarkdownFile, writeMarkdownFile, markdownToNotionBlocks, notionBlocksToMarkdown } from './markdown.js';
import type { SyncConfig, SyncResult, SyncOptions, MarkdownFile, NotionPage } from './types.js';

export class MarkdownNotionSync {
  private notion: NotionSync;
  private config: SyncConfig;
  private markdownDir: string;

  constructor(config: SyncConfig) {
    this.config = config;
    this.notion = new NotionSync(config);
    this.markdownDir = config.markdownDir;
  }

  async sync(options: SyncOptions = {}): Promise<SyncResult> {
    const {
      dryRun = false,
      direction = 'bidirectional',
      force = false,
    } = options;

    const result: SyncResult = {
      synced: 0,
      created: 0,
      updated: 0,
      deleted: 0,
      errors: [],
    };

    try {
      const markdownFiles = readMarkdownDir(this.markdownDir);
      const notionPages = await this.notion.getAllPages();

      const mdByNotionId = new Map<string, MarkdownFile>();
      const mdByTitle = new Map<string, MarkdownFile>();
      const mdByPath = new Map<string, MarkdownFile>();

      for (const file of markdownFiles) {
        mdByPath.set(file.path, file);
        if (file.notionId) {
          mdByNotionId.set(file.notionId, file);
        }
        const title = (file.frontMatter[this.config.frontMatterKeys?.title || 'title'] as string) || file.path;
        mdByTitle.set(title, file);
      }

      const notionById = new Map<string, NotionPage>();
      const notionByTitle = new Map<string, NotionPage>();

      for (const page of notionPages) {
        notionById.set(page.id, page);
        const title = this.notion.extractTitle(page.properties);
        notionByTitle.set(title, page);
      }

      // Markdown → Notion
      if (direction === 'markdown-to-notion' || direction === 'bidirectional') {
        for (const file of markdownFiles) {
          try {
            await this.syncMarkdownToNotion(file, notionById, notionByTitle, result, dryRun, force);
          } catch (error) {
            result.errors.push(`Failed to sync ${file.path}: ${error instanceof Error ? error.message : 'Unknown error'}`);
          }
        }
      }

      // Notion → Markdown
      if (direction === 'notion-to-markdown' || direction === 'bidirectional') {
        for (const page of notionPages) {
          try {
            await this.syncNotionToMarkdown(page, mdByNotionId, mdByTitle, mdByPath, result, dryRun, force);
          } catch (error) {
            result.errors.push(`Failed to sync Notion page ${page.id}: ${error instanceof Error ? error.message : 'Unknown error'}`);
          }
        }
      }

      // Handle deletions (only if not dry run and force)
      if (!dryRun && force) {
        await this.handleDeletions(mdByNotionId, notionById, result);
      }

    } catch (error) {
      result.errors.push(`Sync failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    return result;
  }

  private async syncMarkdownToNotion(
    file: MarkdownFile,
    notionById: Map<string, NotionPage>,
    notionByTitle: Map<string, NotionPage>,
    result: SyncResult,
    dryRun: boolean,
    force: boolean
  ): Promise<void> {
    const title = (file.frontMatter[this.config.frontMatterKeys?.title || 'title'] as string) || file.path;
    const blocks = markdownToNotionBlocks(file.content);
    const properties = this.notion.buildProperties({
      title,
      notionId: file.notionId,
      createdTime: file.frontMatter[this.config.frontMatterKeys?.createdTime || 'createdTime'] as string,
      lastEditedTime: file.frontMatter[this.config.frontMatterKeys?.lastEditedTime || 'lastEditedTime'] as string,
      notionUrl: file.frontMatter[this.config.frontMatterKeys?.url || 'notionUrl'] as string,
    });

    if (file.notionId && notionById.has(file.notionId)) {
      // Update existing page
      const existingPage = notionById.get(file.notionId)!;
      const existingTime = new Date(existingPage.lastEditedTime).getTime();
      const localTime = file.frontMatter[this.config.frontMatterKeys?.lastEditedTime || 'lastEditedTime']
        ? new Date(file.frontMatter[this.config.frontMatterKeys?.lastEditedTime || 'lastEditedTime'] as string).getTime()
        : 0;

      if (force || localTime > existingTime) {
        if (!dryRun) {
          await this.notion.updatePage(file.notionId!, properties);
          await this.notion.updatePageBlocks(file.notionId!, blocks);
        }
        result.updated++;
        result.synced++;
      }
    } else {
      // Create new page or match by title
      const existingByTitle = notionByTitle.get(title);
      if (existingByTitle) {
        // Link existing page
        if (!dryRun) {
          file.notionId = existingByTitle.id;
          writeMarkdownFile(file);
          await this.notion.updatePage(existingByTitle.id, properties);
          await this.notion.updatePageBlocks(existingByTitle.id, blocks);
        }
        result.updated++;
        result.synced++;
      } else {
        // Create new page
        if (!dryRun) {
          const newPage = await this.notion.createPage(properties, blocks);
          file.notionId = newPage.id;
          writeMarkdownFile(file);
        }
        result.created++;
        result.synced++;
      }
    }
  }

  private async syncNotionToMarkdown(
    page: NotionPage,
    mdByNotionId: Map<string, MarkdownFile>,
    mdByTitle: Map<string, MarkdownFile>,
    mdByPath: Map<string, MarkdownFile>,
    result: SyncResult,
    dryRun: boolean,
    force: boolean
  ): Promise<void> {
    const title = this.notion.extractTitle(page.properties);
    const blocks = await this.notion.getPageBlocks(page.id);
    const markdown = notionBlocksToMarkdown(blocks);

    if (mdByNotionId.has(page.id)) {
      // Update existing markdown file
      const file = mdByNotionId.get(page.id)!;
      const existingTime = file.frontMatter[this.config.frontMatterKeys?.lastEditedTime || 'lastEditedTime']
        ? new Date(file.frontMatter[this.config.frontMatterKeys?.lastEditedTime || 'lastEditedTime'] as string).getTime()
        : 0;
      const notionTime = new Date(page.lastEditedTime).getTime();

      if (force || notionTime > existingTime) {
        if (!dryRun) {
          file.content = markdown;
          file.frontMatter[this.config.frontMatterKeys?.title || 'title'] = title;
          file.frontMatter[this.config.frontMatterKeys?.lastEditedTime || 'lastEditedTime'] = page.lastEditedTime;
          file.frontMatter[this.config.frontMatterKeys?.createdTime || 'createdTime'] = page.createdTime;
          file.frontMatter[this.config.frontMatterKeys?.url || 'notionUrl'] = page.url;
          writeMarkdownFile(file);
        }
        result.updated++;
        result.synced++;
      }
    } else {
      // Create new markdown file
      const existingByTitle = mdByTitle.get(title);
      if (existingByTitle) {
        // Link existing file
        if (!dryRun) {
          existingByTitle.notionId = page.id;
          existingByTitle.content = markdown;
          existingByTitle.frontMatter[this.config.frontMatterKeys?.title || 'title'] = title;
          existingByTitle.frontMatter[this.config.frontMatterKeys?.lastEditedTime || 'lastEditedTime'] = page.lastEditedTime;
          existingByTitle.frontMatter[this.config.frontMatterKeys?.createdTime || 'createdTime'] = page.createdTime;
          existingByTitle.frontMatter[this.config.frontMatterKeys?.url || 'notionUrl'] = page.url;
          writeMarkdownFile(existingByTitle);
        }
        result.updated++;
        result.synced++;
      } else {
        // Create new file
        const fileName = title.replace(/[^a-zA-Z0-9-_]/g, '-').toLowerCase() + '.md';
        const filePath = `${this.markdownDir}/${fileName}`;
        const newFile: MarkdownFile = {
          path: filePath,
          frontMatter: {
            [this.config.frontMatterKeys?.title || 'title']: title,
            [this.config.frontMatterKeys?.createdTime || 'createdTime']: page.createdTime,
            [this.config.frontMatterKeys?.lastEditedTime || 'lastEditedTime']: page.lastEditedTime,
            [this.config.frontMatterKeys?.url || 'notionUrl']: page.url,
            [this.config.frontMatterKeys?.id || 'notionId']: page.id,
          },
          content: markdown,
          notionId: page.id,
        };

        if (!dryRun) {
          writeMarkdownFile(newFile);
        }
        result.created++;
        result.synced++;
      }
    }
  }

  private async handleDeletions(
    mdByNotionId: Map<string, MarkdownFile>,
    notionById: Map<string, NotionPage>,
    result: SyncResult
  ): Promise<void> {
    // Find markdown files with notionId that no longer exists in Notion
    for (const [notionId, file] of mdByNotionId) {
      if (!notionById.has(notionId)) {
        // File exists locally but page was deleted in Notion
        // Could delete local file or mark as orphaned
        // For safety, we'll just log it
        result.errors.push(`Orphaned local file (Notion page deleted): ${file.path}`);
      }
    }

    // Find Notion pages that don't have local markdown
    for (const [notionId, page] of notionById) {
      if (!mdByNotionId.has(notionId)) {
        // Page exists in Notion but not locally
        // Could archive in Notion
        result.errors.push(`Orphaned Notion page (no local file): ${page.id} - ${this.notion.extractTitle(page.properties)}`);
      }
    }
  }
}