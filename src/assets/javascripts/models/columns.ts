import { signal, computed, effect, createModel } from "@preact/signals";
import type { AppSettings } from "./settings";

// room kept for the article view when resizing the feed and item lists
const MIN_ARTICLE_WIDTH = 300;
// the feed list header (menus and filters) needs this much
const MIN_FEED_LIST_WIDTH = 200;
const MIN_ITEM_LIST_WIDTH = 200;

function clampColumnWidth(
  width: number,
  min: number,
  otherColumnWidth: number,
  windowWidth = window.innerWidth,
): number {
  const max = Math.max(min, windowWidth - otherColumnWidth - MIN_ARTICLE_WIDTH);
  return Math.min(Math.max(min, width), max);
}

export const ColumnsModel = createModel((settings: AppSettings) => {
  // the 2-column layout shows the articles in the item list, which takes the article view's room
  const isTwoColumn = () => settings.values.layout.value === "2column";

  // the widths as shown: in a smaller window than they were set in, they leave room for the article
  const windowWidth = signal(window.innerWidth);
  const feedListShownWidth = computed(() =>
    clampColumnWidth(
      settings.values.feed_list_width.value,
      MIN_FEED_LIST_WIDTH,
      isTwoColumn() ? 0 : MIN_ITEM_LIST_WIDTH,
      windowWidth.value,
    ),
  );
  const itemListShownWidth = computed(() =>
    clampColumnWidth(
      settings.values.item_list_width.value,
      MIN_ITEM_LIST_WIDTH,
      feedListShownWidth.value,
      windowWidth.value,
    ),
  );

  effect(() => {
    const onResize = () => (windowWidth.value = window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });

  function resizeFeedList(w: number) {
    settings.update({
      feed_list_width: clampColumnWidth(
        w,
        MIN_FEED_LIST_WIDTH,
        isTwoColumn() ? 0 : itemListShownWidth.value,
      ),
    });
  }

  function resizeItemList(w: number) {
    settings.update({
      item_list_width: clampColumnWidth(w, MIN_ITEM_LIST_WIDTH, feedListShownWidth.value),
    });
  }

  return { feedListShownWidth, itemListShownWidth, resizeFeedList, resizeItemList };
});

export type AppColumns = InstanceType<typeof ColumnsModel>;
