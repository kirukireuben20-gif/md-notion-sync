import { Client } from '@notionhq/client';
import type { NotionPage, SyncConfig } from './types.js';

export class NotionSync {
  private client: InstanceType<typeof Client>;
  private databaseId: string;
  private fmKeys: NonNullable<SyncConfig['frontMatterKeys']>;

  constructor(config: SyncConfig) {
    this.client = new Client({ auth: config.notionToken });
    this.databaseId = config.notionDatabaseId;
    this.fmKeys = config.frontMatterKeys ?? {
      id: 'notionId',
      title: 'title',
      createdTime: 'createdTime',
      lastEditedTime: 'lastEditedTime',
      url: 'notionUrl',
    };
  }

  async getAllPages(): Promise<NotionPage[]> {
    const pages: NotionPage[] = [];
    let cursor: string | undefined;

    do {
      const response = await this.client.dataSources.query({
        data_source_id: this.databaseId,
        start_cursor: cursor,
        page_size: 100,
      });

      for (const page of response.results) {
        const p = page as Record<string, unknown>;
        pages.push({
          id: p.id as string,
          properties: p.properties as Record<string, unknown>,
          url: p.url as string,
          createdTime: p.created_time as string,
          lastEditedTime: p.last_edited_time as string,
        });
      }

      cursor = response.next_cursor ?? undefined;
    } while (cursor);

    return pages;
  }

  async getPage(pageId: string): Promise<NotionPage | null> {
    try {
      const page = await this.client.pages.retrieve({ page_id: pageId });
      const p = page as Record<string, unknown>;
      return {
        id: p.id as string,
        properties: p.properties as Record<string, unknown>,
        url: p.url as string,
        createdTime: p.created_time as string,
        lastEditedTime: p.last_edited_time as string,
      };
    } catch {
      return null;
    }
  }

  async getPageBlocks(pageId: string): Promise<unknown[]> {
    const blocks: unknown[] = [];
    let cursor: string | undefined;

    do {
      const response = await this.client.blocks.children.list({
        block_id: pageId,
        start_cursor: cursor,
        page_size: 100,
      });

      blocks.push(...response.results);
      cursor = response.next_cursor ?? undefined;
    } while (cursor);

    return blocks;
  }

  async createPage(properties: Record<string, unknown>, blocks: unknown[]): Promise<NotionPage> {
    const page = await this.client.pages.create({
      parent: { database_id: this.databaseId },
      properties: properties as any,
      children: blocks as any,
    });

    const p = page as Record<string, unknown>;
    return {
      id: p.id as string,
      properties: p.properties as Record<string, unknown>,
      url: p.url as string,
      createdTime: p.created_time as string,
      lastEditedTime: p.last_edited_time as string,
    };
  }

  async updatePage(pageId: string, properties: Record<string, unknown>): Promise<NotionPage> {
    const page = await this.client.pages.update({
      page_id: pageId,
      properties: properties as any,
    });

    const p = page as Record<string, unknown>;
    return {
      id: p.id as string,
      properties: p.properties as Record<string, unknown>,
      url: p.url as string,
      createdTime: p.created_time as string,
      lastEditedTime: p.last_edited_time as string,
    };
  }

  async updatePageBlocks(pageId: string, blocks: unknown[]): Promise<void> {
    const existingBlocks = await this.getPageBlocks(pageId);

    for (const block of existingBlocks) {
      const b = block as Record<string, unknown>;
      if (b.id) {
        await this.client.blocks.delete({ block_id: b.id as string });
      }
    }

    for (let i = 0; i < blocks.length; i += 100) {
      const chunk = blocks.slice(i, i + 100);
      await this.client.blocks.children.append({
        block_id: pageId,
        children: chunk as any,
      });
    }
  }

  async deletePage(pageId: string): Promise<void> {
    await this.client.pages.update({
      page_id: pageId,
      archived: true,
    });
  }

  extractTitle(properties: Record<string, unknown>): string {
    for (const [, value] of Object.entries(properties)) {
      const prop = value as Record<string, unknown>;
      if (prop.type === 'title') {
        const titleArray = prop.title as Array<{ plain_text: string }>;
        return titleArray.map(t => t.plain_text).join('');
      }
    }
    return 'Untitled';
  }

  extractProperty(properties: Record<string, unknown>, name: string, type: string): unknown {
    const prop = properties[name] as Record<string, unknown> | undefined;
    if (!prop || prop.type !== type) return null;
    return prop[type];
  }

  buildProperties(file: { title: string; notionId?: string; createdTime?: string; lastEditedTime?: string; notionUrl?: string }): Record<string, unknown> {
    const titleKey = this.fmKeys.title;
    const createdKey = this.fmKeys.createdTime;
    const editedKey = this.fmKeys.lastEditedTime;
    const urlKey = this.fmKeys.url;

    const props: Record<string, unknown> = {
      [titleKey]: {
        title: [{ text: { content: file.title } }],
      },
    };

    if (file.createdTime) {
      props[createdKey] = { date: { start: file.createdTime } };
    }
    if (file.lastEditedTime) {
      props[editedKey] = { date: { start: file.lastEditedTime } };
    }
    if (file.notionUrl) {
      props[urlKey] = { url: file.notionUrl };
    }

    return props;
  }
}