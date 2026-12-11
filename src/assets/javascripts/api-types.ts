export type ItemStatus = "unread" | "read" | "starred";

export type MediaLinkType = "image" | "audio" | "video" | "thumb";

export interface MediaLink {
  url: string;
  type: MediaLinkType;
  description?: string;
}

export interface Feed {
  id: number;
  folder_id: number | null;
  title: string;
  description: string;
  link: string;
  feed_link: string;
  icon?: string | null;
}

export interface Folder {
  id: number;
  title: string;
  is_expanded: boolean;
}

export interface Item {
  id: number;
  guid: string;
  feed_id: number;
  title: string;
  link: string;
  content?: string;
  date: string;
  status: ItemStatus;
  media_links: MediaLink[];
}

export interface Settings {
  filter: string;
  feed: string;
  feed_list_width: number;
  feed_list_collapsed: boolean;
  item_list_width: number;
  sort_newest_first: boolean;
  mark_read_on_scroll: boolean;
  theme_name: string;
  theme_font: string;
  theme_size: number;
  ui_size: number;
  refresh_rate: number;
  language: string;
  layout: string;
}

export interface FeedStat {
  feed_id: number;
  unread: number;
  starred: number;
}

export interface StatusResponse {
  running: number;
  refresh: boolean;
  stats: FeedStat[];
}

export interface ItemListResponse {
  list: Item[];
  has_more: boolean;
}

export interface FeedLink {
  url: string;
  title: string;
}

export interface FeedCreateSuccess {
  status: "success";
  feed: Feed;
}

export interface FeedCreateMultiple {
  status: "multiple";
  choice: FeedLink[];
}

export type FeedCreateResponse = FeedCreateSuccess | FeedCreateMultiple | { status: "notfound" };

export interface CrawlResponse {
  content: string;
}

export interface FeedCreateData {
  url: string;
  title: string;
  folder_id?: number | null;
}

export interface FeedUpdateData {
  title?: string;
  folder_id?: number | null;
  feed_link?: string;
}

export interface FolderCreateData {
  title: string;
}

export interface FolderUpdateData {
  title?: string;
  is_expanded?: boolean;
}

export interface ItemUpdateData {
  status?: ItemStatus;
}

export interface ItemListQuery {
  feed_id?: string;
  folder_id?: string;
  status?: string;
  search?: string;
  oldest_first?: boolean;
  after?: number;

  [key: string]: string | number | boolean | undefined;
}

export interface ItemMarkQuery {
  feed_id?: string;
  folder_id?: string;
  before?: number;

  [key: string]: string | number | undefined;
}

export interface SettingsUpdateData {
  filter?: string;
  feed?: string;
  feed_list_width?: number;
  feed_list_collapsed?: boolean;
  item_list_width?: number;
  sort_newest_first?: boolean;
  mark_read_on_scroll?: boolean;
  theme_name?: string;
  theme_font?: string;
  theme_size?: number;
  ui_size?: number;
  refresh_rate?: number;
  language?: string;
  layout?: string;
}

export interface FilterParams {
  pattern: string;
  match_content: boolean;
  match_page: boolean;
  // instead of the title
  match_link: boolean;
  case_sensitive: boolean;
  feed_id: number | null;
  enabled: boolean;
}

export interface Filter extends FilterParams {
  id: number;
  hidden: number;
  // article pages checked by the filter that are behind a captcha
  blocked: number;
}

export interface FilterPreviewMatch {
  id: number;
  feed_id: number;
  title: string;
  date: string;
  status: ItemStatus;
  field: "title" | "content" | "page" | "link";
  before: string;
  match: string;
  after: string;
}

export interface FilterPreviewResponse {
  error?: string;
  count: number;
  list: FilterPreviewMatch[];
  // only for filters checking the article page
  pages?: { fetching: boolean; left: number; blocked: number };
}
