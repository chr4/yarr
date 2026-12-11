import { signal, computed, effect, createModel } from "@preact/signals";
import api from "../api";
import { to } from "../utils";
import type { TranslationKey } from "../i18n";
import type { AppSettings } from "./settings";
import type { AppRegistry } from "./registry";
import type { AppItemList } from "./itemlist";
import type { Filter, FilterParams, Item } from "../api-types";

export const FiltersModel = createModel(
  (
    settings: AppSettings,
    registry: AppRegistry,
    itemList: AppItemList,
    onError?: (err: Error, key: TranslationKey) => void,
  ) => {
    const list = signal<Filter[]>([]);
    const show = signal(false);
    // a new filter to start editing, e.g. from "filter similar articles"
    const draft = signal<Partial<FilterParams> | null>(null);

    const hidden = computed(() =>
      list.value.reduce((sum, f) => sum + (f.enabled ? f.hidden : 0), 0),
    );

    async function refresh() {
      const [err, filters] = await to(api.filters.list());
      if (err) {
        onError?.(err, "fail_load");
        return;
      }
      list.value = filters;
    }

    function open(newDraft: Partial<FilterParams> | null = null) {
      draft.value = newDraft;
      itemList.selectedId.value = null;
      show.value = true;
      void refresh();
    }

    function close() {
      show.value = false;
    }

    // start from the selected words, if any, or else from the whole title
    function similar(item: Item, selected: string) {
      const text = selected || item.title;
      open({
        pattern: text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        match_content: !!selected && !item.title.includes(selected),
        feed_id: item.feed_id,
      });
    }

    function changed() {
      void refresh();
      registry.refreshStats();
      // the item list is hidden behind the filters, reload it for when it shows again
      void itemList.reload();
    }

    // selecting a feed or an article leaves the filters
    effect(() => {
      void settings.values.feed.value;
      show.value = false;
    });
    effect(() => {
      if (itemList.selectedId.value !== null) show.value = false;
    });

    void refresh();

    return { list, show, draft, hidden, refresh, open, close, similar, changed };
  },
);

export type AppFilters = InstanceType<typeof FiltersModel>;
