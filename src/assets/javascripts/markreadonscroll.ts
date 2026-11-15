import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { effect, untracked } from "@preact/signals";
import type { RefObject } from "preact";
import api from "./api";
import { to } from "./utils";
import { showToast } from "./components/Toast";
import type { AppSettings } from "./models/settings";
import type { AppRegistry } from "./models/registry";
import type { AppItemList } from "./models/itemlist";
import type { Item, ItemStatus } from "./api-types";

// marks the unread articles read that were visible in the item list and then scrolled out through
// its top, when enabled in the settings, and reveals articles added after everything was scrolled
// past. the list's entries need a data-id attribute
export function useMarkReadOnScroll(
  listRef: RefObject<HTMLElement | null>,
  settings: AppSettings,
  registry: AppRegistry,
  itemList: AppItemList,
) {
  const readObserverRef = useRef<IntersectionObserver | null>(null);
  const observedItemsRef = useRef(new Set<Element>());
  const seenItemsRef = useRef(new WeakSet<Element>());

  const itemListScrolledPast = () => {
    const el = listRef.current;
    const listItems = el?.querySelectorAll(".c-listitem");
    if (!el || !listItems?.length || !el.clientHeight) return false;
    const last = listItems[listItems.length - 1];
    return last.getBoundingClientRect().bottom <= el.getBoundingClientRect().top + el.clientTop;
  };

  const scrollToItem = (item?: Item) => {
    const el = listRef.current;
    const target = item && el?.querySelector(`[data-id="${item.id}"]`);
    if (!el || !target) return;
    const offset = target.getBoundingClientRect().top - el.getBoundingClientRect().top;
    el.scrollTop += offset - el.clientTop - parseFloat(getComputedStyle(el).paddingTop);
  };

  // show the first of the items just added (the next page, a new list) that is left to read,
  // rather than the first unread one in the list, which may be one scrolled over further up
  const revealNewItems = async (added: Item[]) => {
    // read articles are kept in the unread view until the list is reloaded.
    // drop them now, so that only what is left to read is shown
    if (settings.values.filter.value === "unread") {
      const items = itemList.items.value;
      const unread = items.filter(i => i.status !== "read" || i.id === itemList.selectedId.value);
      if (unread.length < items.length) {
        itemList.items.value = unread;
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    const ids = new Set(added.map(i => i.id));
    const shown = itemList.items.value.filter(i => ids.has(i.id));
    scrollToItem(shown.find(i => i.status === "unread") ?? shown[0]);
  };

  useEffect(() => {
    let listed = new Set(itemList.items.peek().map(i => i.id));
    return effect(() => {
      const items = itemList.items.value;
      const added = items.filter(i => !listed.has(i.id));
      listed = new Set(items.map(i => i.id));
      // the old list is still rendered here, the signal's components render later. when everything
      // was already scrolled past, new items would end up out of sight above the viewport
      const scrolledPast =
        added.length > 0 &&
        untracked(() => settings.values.mark_read_on_scroll.value) &&
        itemListScrolledPast();
      if (scrolledPast) setTimeout(() => revealNewItems(added), 0);
    });
  }, []);

  const markScrolledItemsRead = async (scrolled: Item[]) => {
    const setStatus = (ids: Set<number>, status: ItemStatus) => {
      for (const item of scrolled) {
        if (!ids.has(item.id)) continue;
        registry.adjustStats(item.feed_id, status === "unread" ? "read" : "unread", status);
        itemList.setStatus(item.id, status);
      }
      const details = itemList.item.details.value;
      if (details && ids.has(details.id)) itemList.item.details.value = { ...details, status };
    };

    // update optimistically, so that scrolling back and forth does not send duplicate requests
    setStatus(new Set(scrolled.map(i => i.id)), "read");
    const results = await Promise.all(
      scrolled.map(item => to(api.items.update(item.id, { status: "read" }))),
    );

    const failed = results.find(([err]) => err);
    if (!failed) return;
    // revert the failed ones, unless their status was changed in the meantime
    const stillRead = new Set(itemList.items.value.filter(i => i.status === "read").map(i => i.id));
    const revert = scrolled.filter((item, idx) => results[idx][0] && stillRead.has(item.id));
    setStatus(new Set(revert.map(item => item.id)), "unread");
    showToast(
      { title: "fail_update_article", description: failed[0] ?? undefined },
      { level: "fail", closeable: false },
    );
  };

  const onItemIntersect = (entries: IntersectionObserverEntry[]) => {
    const seen = seenItemsRef.current;
    const scrolledOut: Item[] = [];
    for (const entry of entries) {
      // removed items are reported as not intersecting anymore
      if (!entry.target.isConnected) continue;
      if (entry.isIntersecting) {
        seen.add(entry.target);
        continue;
      }
      // ignore items that were never on screen (e.g. new items inserted above the viewport)
      // and the hidden list on small screens
      if (!seen.has(entry.target) || !entry.rootBounds?.height) continue;
      // only items that left through the top were scrolled past
      if (entry.boundingClientRect.bottom > entry.rootBounds.top) continue;
      seen.delete(entry.target);
      const id = Number((entry.target as HTMLElement).dataset.id);
      const item = itemList.items.value.find(i => i.id === id);
      // the selected item is marked read as it is opened, counting it here too would count it twice
      if (item?.status === "unread" && item.id !== itemList.selectedId.value)
        scrolledOut.push(item);
    }
    if (settings.values.mark_read_on_scroll.value && scrolledOut.length)
      markScrolledItemsRead(scrolledOut);
  };
  const onItemIntersectRef = useRef(onItemIntersect);
  onItemIntersectRef.current = onItemIntersect;

  useEffect(() => {
    const observer = new IntersectionObserver(entries => onItemIntersectRef.current(entries), {
      root: listRef.current,
    });
    readObserverRef.current = observer;
    return () => observer.disconnect();
  }, []);

  // observe the rendered list items, before the browser computes the next intersections
  useLayoutEffect(() => {
    const observer = readObserverRef.current;
    const list = listRef.current;
    if (!observer || !list) return;
    const observed = observedItemsRef.current;
    const current = new Set(list.querySelectorAll(".c-listitem[data-id]"));
    for (const el of observed) {
      if (!current.has(el)) {
        observer.unobserve(el);
        observed.delete(el);
      }
    }
    for (const el of current) {
      if (!observed.has(el)) {
        observer.observe(el);
        observed.add(el);
      }
    }
  });
}
