import { createModel } from "@preact/signals";
import type { AppSettings } from "./settings";

// room kept for the article view when resizing the feed and item lists
const MIN_ARTICLE_WIDTH = 300;

function clampColumnWidth(width: number, min: number, otherColumnWidth: number): number {
  const max = Math.max(min, window.innerWidth - otherColumnWidth - MIN_ARTICLE_WIDTH);
  return Math.min(Math.max(min, width), max);
}

export const ColumnsModel = createModel((settings: AppSettings) => {
  // the 2-column layout shows the articles in the item list, which takes the article view's room
  const itemListSpace = () =>
    settings.values.layout.value === "2column" ? 0 : settings.values.item_list_width.value;

  function resizeFeedList(w: number) {
    settings.update({ feed_list_width: clampColumnWidth(w, 150, itemListSpace()) });
  }

  function resizeItemList(w: number) {
    settings.update({
      item_list_width: clampColumnWidth(w, 200, settings.values.feed_list_width.value),
    });
  }

  return { resizeFeedList, resizeItemList };
});

export type AppColumns = InstanceType<typeof ColumnsModel>;
