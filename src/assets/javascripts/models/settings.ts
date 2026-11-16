import { signal, createModel } from "@preact/signals";
import type { Signal } from "@preact/signals";
import type { Lang, TranslationKey } from "../i18n";
import type { Settings, SettingsUpdateData } from "../api-types";
import { debounce } from "../utils";
import api from "../api";

export type Filter = "" | "starred" | "unread";
export type Theme = "system" | "light" | "sepia" | "night";
export type ThemeFont = "" | "serif" | "monospace";
export type Layout = "3column" | "2column";

export const UI_SIZE_MIN = 0.8;
export const UI_SIZE_MAX = 1.6;

// the stored interface size, or the default for anything out of range
export function validUISize(size: unknown): number {
  return typeof size === "number" && size >= UI_SIZE_MIN && size <= UI_SIZE_MAX ? size : 1;
}

// the minimum list widths grow with the interface size, the column headers would not fit otherwise
export function clampListWidth(w: number, uiSize: number): number {
  const min = Math.round(200 * uiSize);
  return Math.min(Math.max(min, w), Math.max(min, 700));
}

export const SettingsModel = createModel(
  (initial: Partial<Settings> = {}, onError?: (err: Error, key: TranslationKey) => void) => {
    const values = {
      filter: signal<Filter>((initial.filter as Filter) || ""),
      feed: signal<string | null>(initial.feed ?? null),
      feed_list_width: signal<number>(initial.feed_list_width || 300),
      item_list_width: signal<number>(initial.item_list_width || 300),
      sort_newest_first: signal<boolean>(initial.sort_newest_first ?? true),
      theme_name: signal<Theme>((initial.theme_name as Theme) || "system"),
      theme_font: signal<ThemeFont>((initial.theme_font as ThemeFont) || ""),
      theme_size: signal<number>(initial.theme_size || 1),
      ui_size: signal<number>(validUISize(initial.ui_size)),
      refresh_rate: signal<number>(initial.refresh_rate || 0),
      language: signal<Lang>((initial.language as Lang) || "en"),
      layout: signal<Layout>((initial.layout as Layout) || '3column'),
    } satisfies Record<keyof SettingsUpdateData, Signal<unknown>>;

    const save = (data: SettingsUpdateData) => {
      api.settings.update(data).catch(err => {
        onError?.(err, "fail_save_settings");
      });
    };

    // one for each width: saving the other one must not cancel a pending save
    const saveFeedListWidth = debounce((w: number) => save({ feed_list_width: w }), 1000);
    const saveItemListWidth = debounce((w: number) => save({ item_list_width: w }), 1000);

    const assign = (patch: SettingsUpdateData) => {
      for (const key of Object.keys(patch) as (keyof SettingsUpdateData)[]) {
        const value = patch[key];
        if (value === undefined) continue;
        (values[key] as Signal<unknown>).value = value;
      }
    };

    return {
      values,

      update(partial: SettingsUpdateData) {
        assign(partial);

        const { feed_list_width, item_list_width, ...rest } = partial;
        if (feed_list_width !== undefined) saveFeedListWidth(feed_list_width);
        if (item_list_width !== undefined) saveItemListWidth(item_list_width);

        if (Object.keys(rest).length > 0) save(rest);
      },
    };
  },
);

export type AppSettings = InstanceType<typeof SettingsModel>;
