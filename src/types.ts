export interface SyncConfig {
  notionToken: string;
  notionDatabaseId: string;
  markdownDir: string;
  frontMatterKeys?: {
    id: string;
    title: string;
    createdTime: string;
    lastEditedTime: string;
    url: string;
  };
}

export interface MarkdownFile {
  path: string;
  frontMatter: Record<string, unknown>;
  content: string;
  notionId?: string;
}

export interface NotionPage {
  id: string;
  properties: Record<string, unknown>;
  url: string;
  createdTime: string;
  lastEditedTime: string;
}

export interface SyncResult {
  synced: number;
  created: number;
  updated: number;
  deleted: number;
  errors: string[];
}

export interface SyncOptions {
  dryRun?: boolean;
  direction?: 'markdown-to-notion' | 'notion-to-markdown' | 'bidirectional';
  force?: boolean;
}