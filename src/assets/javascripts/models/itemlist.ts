import { signal, computed, effect, untracked, createModel } from "@preact/signals";
import type { Signal } from "@preact/signals";
import api from "../api";
import { to } from "../utils";
import type { TranslationKey } from "../i18n";
import type { AppSettings } from "./settings";
import type { AppRegistry } from "./registry";
import type { Item, ItemListQuery, ItemStatus } from "../api-types";

const ItemModel = createModel(
  (
    selectedId: Signal<number | null>,
    setStatus: (id: number, status: ItemStatus) => void,
    registry: AppRegistry,
    onError?: (err: Error, key: TranslationKey) => void,
  ) => {
    const details = signal<Item | null>(null);
    const loading = signal(false);

    const selectedFeedId = computed(() => details.value?.feed_id ?? null);

    // Load details and auto-read, only while an article is selected.
    effect(() => {
      const id = selectedId.value;
      if (id === null) {
        details.value = null;
        return;
      }

      untracked(async () => {
        loading.value = true;
        const [err, item] = await to(api.items.get(id));
        if (selectedId.value !== id) return;
        loading.value = false;

        if (err) {
          onError?.(err, "fail_load");
          return;
        }

        details.value = item;

        if (item.status === "unread") {
          const [updateErr] = await to(api.items.update(item.id, { status: "read" }));
          if (selectedId.value !== item.id) return;
          if (updateErr) {
            onError?.(updateErr, "fail_update_article");
            return;
          }
          registry.adjustStats(item.feed_id, "unread", "read");
          setStatus(item.id, "read");
          details.value = { ...item, status: "read" };
        }
      });
    });

    async function toggle(item: Item, target: ItemStatus) {
      const oldstatus = item.status;
      const newstatus = item.status !== target ? target : "read";

      const [err] = await to(api.items.update(item.id, { status: newstatus }));
      if (err) {
        onError?.(err, "fail_update_article");
        return;
      }

      registry.adjustStats(item.feed_id, oldstatus, newstatus);
      setStatus(item.id, newstatus);
      item.status = newstatus;
      if (details.value?.id === item.id) {
        details.value = { ...details.value, status: newstatus };
      }
    }

    return { details, loading, selectedFeedId, toggle };
  },
);

export type AppItem = InstanceType<typeof ItemModel>;

export const ItemListModel = createModel(
  (
    settings: AppSettings,
    registry: AppRegistry,
    onError?: (err: Error, key: TranslationKey) => void,
  ) => {
    const items = signal<Item[]>([]);
    const hasMore = signal(true);
    const loading = signal(false);
    const search = signal("");
    const resetCount = signal(0);
    const selectedId = signal<number | null>(null);
    // new items fetched in the background, for the list to add where it sees fit
    const pending = signal<Item[]>([]);
    // the new items might not connect to the loaded ones, the list has to be reloaded
    const pendingGap = signal(false);

    let activeReq = 0;

    function buildQuery(): ItemListQuery {
      const query: ItemListQuery = {};
      const selected = settings.values.feed.value;
      if (selected) {
        const [type, guid] = selected.split(":", 2);
        if (type === "feed") query.feed_id = guid;
        else if (type === "folder") query.folder_id = guid;
      }
      if (settings.values.filter.value) query.status = settings.values.filter.value;
      if (search.value) query.search = search.value;
      if (!settings.values.sort_newest_first.value) query.oldest_first = true;
      return query;
    }

    async function load(reset = true) {
      if (reset) {
        pending.value = [];
        pendingGap.value = false;
      }
      if (settings.values.feed.value === null) {
        items.value = [];
        hasMore.value = false;
        loading.value = false;
        return;
      }

      const reqId = ++activeReq;

      if (reset) {
        items.value = [];
        hasMore.value = true;
      }

      const query = buildQuery();
      if (!reset && items.value.length > 0) {
        query.after = items.value[items.value.length - 1].id;
      }

      loading.value = true;
      const [err, data] = await to(api.items.list(query));

      if (reqId !== activeReq) return;
      loading.value = false;

      if (err) {
        onError?.(err, "fail_load");
        return;
      }

      items.value = reset ? data.list : items.value.concat(data.list);
      hasMore.value = data.has_more;
      if (reset) resetCount.value++;
    }

    function loadMore() {
      if (!hasMore.value || loading.value) return;
      void load(false);
    }

    async function markAllRead(): Promise<boolean> {
      const query = buildQuery();
      const [err] = await to(
        api.items.mark_read({ folder_id: query.folder_id, feed_id: query.feed_id }),
      );
      if (err) {
        onError?.(err, "fail_update_article");
        return false;
      }
      items.value = [];
      pending.value = [];
      pendingGap.value = false;
      hasMore.value = false;
      selectedId.value = null;
      registry.refreshStats();
      return true;
    }

    // same order as the server: by date, then by id
    function compareItems(a: Item, b: Item): number {
      const diff = Date.parse(a.date) - Date.parse(b.date) || a.id - b.id;
      return settings.values.sort_newest_first.value ? -diff : diff;
    }

    // fetch the new items without resetting the list,
    // so that the scroll position, selection and loaded pages are kept
    async function mergeNew() {
      if (settings.values.feed.value === null || loading.value) return;
      if (!items.value.length) return load(true);

      const query = buildQuery();
      const [err, data] = await to(api.items.list(query));
      if (err || loading.value) return;
      if (JSON.stringify(query) !== JSON.stringify(buildQuery())) return;

      const known = new Set(items.value.concat(pending.value).map(i => i.id));
      const fresh = data.list.filter(i => !known.has(i.id));
      // the whole first page is new, there may be a gap to the loaded items
      if (data.has_more && fresh.length === data.list.length) {
        pending.value = pending.value.concat(fresh);
        pendingGap.value = true;
        return;
      }

      // items sorted after the last loaded one arrive with the next page
      const last = items.value[items.value.length - 1];
      const added = hasMore.value ? fresh.filter(i => compareItems(i, last) < 0) : fresh;
      if (added.length) pending.value = pending.value.concat(added);

      // new items beyond the first page of a fully loaded list
      if (!hasMore.value && data.has_more) {
        hasMore.value = true;
        void load(false);
      }
    }

    // add pending items to the list, in order
    function insertPending(insert: Item[]) {
      pending.value = pending.value.filter(i => !insert.includes(i));
      items.value = items.value.concat(insert).sort(compareItems);
    }

    // the feed stats changed on the server, e.g. by a refresh in the background
    effect(() => {
      if (registry.statsUpdates.value) untracked(() => void mergeNew());
    });

    function setStatus(id: number, status: ItemStatus) {
      items.value = items.value.map(i => (i.id === id ? { ...i, status } : i));
    }

    async function navigate(dir: number) {
      if (selectedId.value === null) {
        if (items.value.length) selectedId.value = items.value[0].id;
        return;
      }

      const idx = items.value.findIndex(x => x.id === selectedId.value);
      if (idx === -1) return;

      // moving past the loaded list: fetch the next page
      if (idx + dir >= items.value.length && hasMore.value && !loading.value) {
        await load(false);
      }

      const next = items.value[idx + dir];
      if (next) selectedId.value = next.id;
    }

    const canPrev = computed(() => {
      const list = items.value;
      return Boolean(list.length && selectedId.value !== list[0].id);
    });
    const canNext = computed(() => {
      const list = items.value;
      return Boolean(list.length && selectedId.value !== list[list.length - 1].id);
    });

    const item = new ItemModel(selectedId, setStatus, registry, onError);

    let lastFeed: string | null | undefined;
    let lastFilter: string | undefined;
    let lastNewestFirst: boolean | undefined;
    let lastSearch = "";
    let searchTimer: ReturnType<typeof setTimeout> | undefined;

    effect(() => {
      const feed = settings.values.feed.value;
      const filter = settings.values.filter.value;
      const newestFirst = settings.values.sort_newest_first.value;
      const searchTerm = search.value;

      const queryChanged =
        feed !== lastFeed || filter !== lastFilter || newestFirst !== lastNewestFirst;
      const searchChanged = searchTerm !== lastSearch;

      lastFeed = feed;
      lastFilter = filter;
      lastNewestFirst = newestFirst;
      lastSearch = searchTerm;

      clearTimeout(searchTimer);
      if (queryChanged) {
        selectedId.value = null;
        untracked(() => void load(true));
      } else if (searchChanged) {
        searchTimer = setTimeout(() => untracked(() => void load(true)), 500);
      }
    });

    effect(() => () => clearTimeout(searchTimer));

    return {
      items,
      hasMore,
      loading,
      search,
      resetCount,
      selectedId,
      pending,
      pendingGap,
      compareItems,
      insertPending,
      reload: () => load(true),
      navigate,
      canPrev,
      canNext,
      item,
      loadMore,
      markAllRead,
      setStatus,
    };
  },
);

export type AppItemList = InstanceType<typeof ItemListModel>;
