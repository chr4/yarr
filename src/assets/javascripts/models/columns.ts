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

  // the minimum widths grow with the interface size, the column headers would not fit otherwise
  const scaledWidth = (w: number) => Math.round(w * settings.values.ui_size.value);

  // the widths as shown: in a smaller window than they were set in, they leave room for the article
  const windowWidth = signal(window.innerWidth);
  const feedListShownWidth = computed(() =>
    clampColumnWidth(
      settings.values.feed_list_width.value,
      scaledWidth(MIN_FEED_LIST_WIDTH),
      isTwoColumn() ? 0 : scaledWidth(MIN_ITEM_LIST_WIDTH),
      windowWidth.value,
    ),
  );
  const itemListShownWidth = computed(() =>
    clampColumnWidth(
      settings.values.item_list_width.value,
      scaledWidth(MIN_ITEM_LIST_WIDTH),
      settings.values.feed_list_collapsed.value ? 0 : feedListShownWidth.value,
      windowWidth.value,
    ),
  );

  effect(() => {
    const onResize = () => (windowWidth.value = window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });

  function setFeedListCollapsed(collapsed: boolean) {
    if (settings.values.feed_list_collapsed.value === collapsed) return;
    settings.update({ feed_list_collapsed: collapsed });
  }

  function resizeFeedList(w: number) {
    // dragging the feed list narrow enough collapses it, dragging it back out expands it
    setFeedListCollapsed(w < 100);
    if (settings.values.feed_list_collapsed.value) return;
    const clamped = clampColumnWidth(
      w,
      scaledWidth(MIN_FEED_LIST_WIDTH),
      isTwoColumn() ? 0 : itemListShownWidth.value,
    );
    settings.update({ feed_list_width: clamped });
  }

  function resetFeedList() {
    setFeedListCollapsed(false);
    resizeFeedList(300);
  }

  function resizeItemList(w: number) {
    const feedListSpace = settings.values.feed_list_collapsed.value ? 0 : feedListShownWidth.value;
    const clamped = clampColumnWidth(w, scaledWidth(MIN_ITEM_LIST_WIDTH), feedListSpace);
    settings.update({ item_list_width: clamped });
  }

  return {
    feedListShownWidth,
    itemListShownWidth,
    resizeFeedList,
    resetFeedList,
    resizeItemList,
  };
});

export type AppColumns = InstanceType<typeof ColumnsModel>;
