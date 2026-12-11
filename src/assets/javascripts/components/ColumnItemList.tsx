import { effect, untracked, useComputed } from "@preact/signals";
import type { Signal } from "@preact/signals";
import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef } from "preact/hooks";
import api from "../api";
import { debounce, scrollto, to } from "../utils";
import { useI18n } from "../i18n";
import type { AppSettings } from "../models/settings";
import type { AppRegistry } from "../models/registry";
import type { AppColumns } from "../models/columns";
import type { AppItemList } from "../models/itemlist";
import type { AppFilters } from "../models/filters";
import type { Feed, Folder, Item } from "../api-types";
import Drag from "./Drag";
import Icon from "./Icon";
import Tooltip from "./Tooltip";
import RelativeTime from "./RelativeTime";
import DropdownFeed from "./DropdownFeed";
import DropdownFolder from "./DropdownFolder";
import ColumnItemView from "./ColumnItemView";
import { feedListShownCollapsed } from "./ColumnFeedList";
import type { ColumnItemViewHandle } from "./ColumnItemView";
import { showToast } from "./Toast";
import { useMarkReadOnScroll } from "../markreadonscroll";

interface ColumnItemListProps {
  settings: AppSettings;
  registry: AppRegistry;
  columns: AppColumns;
  itemList: AppItemList;
  filters: AppFilters;
}

interface RowProps {
  item: Item;
  selected: Signal<number | null>;
  feedTitle?: string;
  feedIcon?: string | null;
  language: string;
  rowRef: RefObject<HTMLAnchorElement | null>;
}

interface RowExpandableProps extends RowProps {
  itemList: AppItemList;
  registry: AppRegistry;
  settings: AppSettings;
  filters: AppFilters;
  handleRef: { current: ColumnItemViewHandle | null };
}

// a plain click selects the item (or unselects it again); modifier clicks (ctrl/cmd/shift) open
// the link natively
function selectItem(e: MouseEvent, item: Item, selected: Signal<number | null>) {
  if (item.link && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
  e.preventDefault();
  selected.value = selected.value === item.id ? null : item.id;
  // a click focuses the entry, which kept a focus ring on it (and Enter acting on it) after moving
  // on with the keyboard. entries chosen with the keyboard (detail 0) keep the focus
  if (e.detail > 0) (e.currentTarget as HTMLElement).blur();
}

function FeedIcon({ src }: { src?: string | null }) {
  return src ? (
    <img className="c-icon" src={src} alt="" loading="lazy" draggable={false} />
  ) : (
    <Icon name="rss" />
  );
}

function Row({ item, selected, feedTitle, feedIcon, language, rowRef }: RowProps) {
  const { t } = useI18n();

  return (
    <a
      ref={selected.value === item.id ? rowRef : undefined}
      data-id={item.id}
      className={`c-listitem d-flex flex-column user-select-none ${
        item.status === "read" ? "is-read" : ""
      }`}
      href={item.link || undefined}
      target="_blank"
      rel="noopener noreferrer"
      draggable={false}
      role="radio"
      aria-checked={selected.value === item.id}
      onClick={e => selectItem(e, item, selected)}>
      <div
        style={{ lineHeight: "100%", opacity: 0.7, marginBottom: "0.1rem" }}
        className="d-flex align-items-center">
        <Icon
          small
          name={item.status === "starred" ? "star-full" : "circle-full"}
          className={`indicator me-1 ${item.status === "read" ? "is-hidden" : ""}`}
        />
        <small className="flex-fill text-truncate me-1">{feedTitle}</small>
        <small className="flex-shrink-0">
          <RelativeTime val={item.date} locale={language} />
        </small>
      </div>
      <div className="c-listitem-title text-break line-clamp-3">
        <FeedIcon src={feedIcon} />
        {item.title || t("untitled")}
      </div>
    </a>
  );
}

function RowExpandable({
  item,
  selected,
  feedTitle,
  feedIcon,
  language,
  itemList,
  registry,
  settings,
  filters,
  handleRef,
  rowRef,
}: RowExpandableProps) {
  const { t } = useI18n();

  return (
    <div className="c-listwrap">
      <a
        ref={selected.value === item.id ? rowRef : undefined}
        data-id={item.id}
        className={`c-listitem d-flex flex-column user-select-none ${
          item.status === "read" ? "is-read" : ""
        }`}
        href={item.link || undefined}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        role="radio"
        aria-checked={selected.value === item.id}
        onClick={e => selectItem(e, item, selected)}>
        <div
          style={{ lineHeight: "100%", opacity: 0.7, marginBottom: "0.1rem" }}
          className="d-flex align-items-center">
          <Icon
            small
            name={item.status === "starred" ? "star-full" : "circle-full"}
            className={`indicator me-1 ${item.status === "read" ? "is-hidden" : ""}`}
          />
          <small>
            <RelativeTime val={item.date} locale={language} />
          </small>
        </div>
        <div className="c-listitem-title text-break line-clamp-3">
          <FeedIcon src={feedIcon} />
          {item.title || t("untitled")}{" "}
          <small className="fst-italic opacity-50 text-nowrap">{`(${feedTitle})`}</small>
        </div>
      </a>
      {selected.value === item.id && (
        <div className="c-listbody">
          <ColumnItemView
            itemList={itemList}
            registry={registry}
            settings={settings}
            filters={filters}
            handleRef={handleRef}
            show="inline"
          />
        </div>
      )}
    </div>
  );
}

export default function ColumnItemList({
  settings,
  registry,
  columns,
  itemList,
  filters,
}: ColumnItemListProps) {
  const { t } = useI18n();

  const currentFeed = useComputed(() => {
    const [type, guid] = (settings.values.feed.value || "").split(":", 2);
    return type === "feed" ? registry.feedsById.value[Number(guid)] || null : null;
  });
  const currentFolder = useComputed(() => {
    const [type, guid] = (settings.values.feed.value || "").split(":", 2);
    return type === "folder" ? registry.foldersById.value[Number(guid)] || null : null;
  });
  const unreadCount = useComputed(() => {
    if (currentFeed.value) return registry.stats.value.feeds[currentFeed.value.id]?.unread || 0;
    if (currentFolder.value)
      return registry.stats.value.folders[currentFolder.value.id]?.unread || 0;
    if (settings.values.feed.value === "") return registry.stats.value.total.unread;
    return 0;
  });
  const searchScope = useComputed(() => {
    return (
      currentFeed.value?.title ||
      currentFolder.value?.title ||
      (settings.values.filter.value === "unread"
        ? t("all_unread")
        : settings.values.filter.value === "starred"
          ? t("all_starred")
          : t("all_feeds"))
    );
  });

  const isTwoColumn = settings.values.layout.value === "2column";

  const itemListRef = useRef<HTMLDivElement>(null);
  const spinnerRef = useRef<HTMLDivElement>(null);
  const itemViewRef = useRef<ColumnItemViewHandle>(null);
  const selectedRef = useRef<HTMLAnchorElement | null>(null);

  useMarkReadOnScroll(itemListRef, settings, registry, itemList);

  useMarkReadOnScroll(itemListRef, settings, registry, itemList);

  // Load the next page when the loading indicator enters the viewport.
  // Re-runs after each page so short lists keep filling the column.
  useEffect(() => {
    const scroll = itemListRef.current;
    const target = spinnerRef.current;
    if (!scroll || !target) return;
    const io = new IntersectionObserver(
      entries => entries.some(e => e.isIntersecting) && itemList.loadMore(),
      { root: scroll, rootMargin: "0px 0px 100px 0px" },
    );
    io.observe(target);
    return () => io.disconnect();
  }, [itemList, itemList.items.value.length, itemList.loading.value]);

  // add the new items fetched in the background only where they show up on screen or below it.
  // added further up, they would be out of sight, and the visible entries could be pushed up out
  // of view. the others are held back
  const insertPendingItems = () => {
    const el = itemListRef.current;
    const items = itemList.items.value;
    const pending = itemList.pending.value;
    if (!el || !pending.length || !items.length) return;
    const rows = el.querySelectorAll<HTMLElement>(".c-listitem");
    if (rows.length !== items.length) return; // not rendered yet, retried on scroll
    const viewTop = el.getBoundingClientRect().top + el.clientTop;
    // nothing loaded is visible anymore, or the list is hidden (responsive design)
    const all = !el.clientHeight || rows[rows.length - 1].getBoundingClientRect().bottom <= viewTop;

    if (itemList.pendingGap.value) {
      if (all || el.scrollTop === 0) itemList.reload();
      return;
    }

    const insert = all
      ? pending
      : pending.filter(item => {
          const index = items.findIndex(i => itemList.compareItems(item, i) < 0);
          return index === -1 || rows[index].getBoundingClientRect().top >= viewTop;
        });
    if (!insert.length) return;
    // keep the scroll position, so that the entries below the new items move down. browsers with
    // scroll anchoring would keep them in place instead and move the new items out of sight
    const scrollTop = el.scrollTop;
    // when everything was already scrolled past, the new items are revealed instead (as articles
    // loaded then are), they would end up out of sight above the viewport otherwise
    const reveal = settings.values.mark_read_on_scroll.value && all;
    itemList.insertPending(insert);
    if (!reveal) setTimeout(() => (el.scrollTop = scrollTop), 0);
  };
  const insertPendingItemsRef = useRef(insertPendingItems);
  insertPendingItemsRef.current = insertPendingItems;

  useEffect(
    () =>
      effect(() => {
        if (itemList.pending.value.length) untracked(() => insertPendingItemsRef.current());
      }),
    [itemList],
  );

  // held back items are added once the list is scrolled up to where they belong
  const onItemListScroll = useMemo(() => debounce(() => insertPendingItemsRef.current(), 200), []);

  const showPendingItems = async () => {
    const el = itemListRef.current;
    if (!el) return;
    if (itemList.pendingGap.value) {
      el.scrollTop = 0;
      return itemList.reload();
    }
    const pending = itemList.pending.value;
    const first = pending.reduce((a, b) => (itemList.compareItems(a, b) < 0 ? a : b));
    itemList.insertPending(pending);
    await new Promise(resolve => setTimeout(resolve, 0));
    const row =
      el.querySelectorAll<HTMLElement>(".c-listitem")[itemList.items.value.indexOf(first)];
    if (!row) return;
    const offset = row.getBoundingClientRect().top - el.getBoundingClientRect().top;
    el.scrollTop += offset - el.clientTop - parseFloat(getComputedStyle(el).paddingTop);
  };

  // Scroll to the selected item
  useLayoutEffect(() => {
    if (itemList.selectedId.value === null) return;

    const scroll = itemListRef.current;
    const target = selectedRef.current;
    if (!scroll || !target) return;
    if (isTwoColumn) {
      // Expanded item shows its body below the row, so pin the row to the top.
      const padding = parseFloat(getComputedStyle(scroll).paddingTop) || 0;
      const scrollRect = scroll.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const offset = targetRect.top - scrollRect.top - scroll.clientTop + scroll.scrollTop;
      scroll.scrollTo({ top: offset - padding, behavior: "instant" });
    } else {
      scrollto(target, scroll);
    }
  }, [itemList.selectedId.value, isTwoColumn]);

  // Reset scroll when the item query changes
  useEffect(() => {
    if (itemListRef.current) itemListRef.current.scrollTop = 0;
  }, [
    settings.values.feed.value,
    settings.values.filter.value,
    settings.values.sort_newest_first.value,
  ]);

  // Feed & folder actions
  const renameFeed = async (feed: Feed) => {
    const title = prompt(t("prompt_new_title"), feed.title);
    if (!title) return;
    const [err] = await to(api.feeds.update(feed.id, { title }));
    if (err) showToast({ title: "fail_save_feed", description: err }, { level: "fail" });
    else
      registry.feeds.value = registry.feeds.value.map(f =>
        f.id === feed.id ? { ...f, title } : f,
      );
  };

  const updateFeedLink = async (feed: Feed) => {
    const feed_link = prompt(t("prompt_feed_link"), feed.feed_link);
    if (feed_link === null) return;
    const [err] = await to(api.feeds.update(feed.id, { feed_link }));
    if (err) showToast({ title: "fail_save_feed", description: err }, { level: "fail" });
    else
      registry.feeds.value = registry.feeds.value.map(f =>
        f.id === feed.id ? { ...f, feed_link } : f,
      );
  };

  const moveFeed = async (feed: Feed, folder_id: number | null) => {
    const [err] = await to(api.feeds.update(feed.id, { folder_id }));
    if (err) showToast({ title: "fail_save_feed", description: err }, { level: "fail" });
    else {
      registry.feeds.value = registry.feeds.value.map(f =>
        f.id === feed.id ? { ...f, folder_id } : f,
      );
      registry.refreshStats();
    }
  };

  const moveFeedToNewFolder = async (feed: Feed) => {
    const title = prompt(t("prompt_folder_name"));
    if (!title) return;
    const [folderErr, folder] = await to(api.folders.create({ title }));
    if (folderErr) {
      showToast({ title: "fail_save_folder", description: folderErr }, { level: "fail" });
      return;
    }
    const [updateErr] = await to(api.feeds.update(feed.id, { folder_id: folder.id }));
    if (updateErr) {
      showToast({ title: "fail_save_feed", description: updateErr }, { level: "fail" });
      return;
    }
    await registry.refresh();
    registry.refreshStats();
  };

  const deleteFeed = async (feed: Feed) => {
    if (!confirm(t("confirm_delete", { name: feed.title }))) return;
    const [err] = await to(api.feeds.delete(feed.id));
    if (err) showToast({ title: "fail_save_feed", description: err }, { level: "fail" });
    else {
      // the collapsed feed list has no way to pick another feed, show all of them instead
      settings.values.feed.value = feedListShownCollapsed(settings) ? "" : null;
      registry.refreshStats();
      registry.refresh();
    }
  };

  const renameFolder = async (folder: Folder) => {
    const title = prompt(t("prompt_new_title"), folder.title);
    if (!title) return;
    const [err] = await to(api.folders.update(folder.id, { title }));
    if (err) showToast({ title: "fail_save_folder", description: err }, { level: "fail" });
    else {
      registry.folders.value = registry.folders.value
        .map(f => (f.id === folder.id ? { ...f, title } : f))
        .sort((a, b) => a.title.localeCompare(b.title));
    }
  };

  const deleteFolder = async (folder: Folder) => {
    if (!confirm(t("confirm_delete", { name: folder.title }))) return;
    const [err] = await to(api.folders.delete(folder.id));
    if (err) showToast({ title: "fail_save_folder", description: err }, { level: "fail" });
    else {
      // the collapsed feed list has no way to pick another feed, show all of them instead
      settings.values.feed.value = feedListShownCollapsed(settings) ? "" : null;
      registry.refreshStats();
      registry.refresh();
    }
  };

  return (
    <div
      id="col-item-list"
      className={`vh-100 position-relative d-flex flex-column border-end ${
        isTwoColumn ? "flex-grow-1" : "flex-shrink-0"
      }`}
      style={isTwoColumn ? undefined : { width: `${columns.itemListShownWidth.value}px` }}>
      {!isTwoColumn && (
        <Drag onResize={columns.resizeItemList} onReset={() => columns.resizeItemList(300)} />
      )}
      <div className="px-2 py-1 d-flex gap-1 align-items-center">
        <Tooltip label={t("show_feeds")} className="d-md-none">
          <button
            type="button"
            className="c-button-pill"
            aria-label={t("show_feeds")}
            onClick={() => (settings.values.feed.value = null)}>
            <Icon name="chevron-left" />
          </button>
        </Tooltip>
        <Tooltip
          label={`${t("show_first")}: ${
            settings.values.sort_newest_first.value ? t("new") : t("old")
          }`}>
          <button
            type="button"
            className="c-button-pill"
            aria-label={t("show_first")}
            onClick={() => {
              const next = !settings.values.sort_newest_first.value;
              settings.update({ sort_newest_first: next });
            }}>
            <Icon
              name={settings.values.sort_newest_first.value ? "sort-new-first" : "sort-old-first"}
            />
          </button>
        </Tooltip>

        <div className="c-search flex-grow-1">
          <Icon name="search" />
          <input
            id="searchbar"
            type="search"
            className="d-block"
            value={itemList.search}
            placeholder={t("search_placeholder", { scope: searchScope.value })}
            onInput={e => (itemList.search.value = (e.target as HTMLInputElement).value)}
            onKeyDown={e => {
              e.stopPropagation();
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") {
                itemList.search.value = "";
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
        </div>

        {/* not in the starred view, where the list is not about what is left to read */}
        {unreadCount.value > 0 && settings.values.filter.value !== "starred" && (
          <Tooltip label={t("unread_count", { count: unreadCount.value })}>
            <small className="flex-shrink-0 d-flex align-items-center gap-1 opacity-75 user-select-none">
              <Icon small name="circle-full" />
              {unreadCount.value}
            </small>
          </Tooltip>
        )}

        {settings.values.filter.value === "unread" && (
          <Tooltip label={t("mark_all_read")}>
            <button
              type="button"
              className="c-button-pill"
              aria-label={t("mark_all_read")}
              onClick={() => itemList.markAllRead()}>
              <Icon name="check" />
            </button>
          </Tooltip>
        )}

        {currentFeed.value ? (
          <DropdownFeed
            feed={currentFeed.value}
            folders={registry.folders.value}
            onRename={renameFeed}
            onUpdateLink={updateFeedLink}
            onMove={moveFeed}
            onMoveToNewFolder={moveFeedToNewFolder}
            onDelete={deleteFeed}
          />
        ) : currentFolder.value ? (
          <DropdownFolder
            folder={currentFolder.value}
            onRename={renameFolder}
            onDelete={deleteFolder}
          />
        ) : (
          <Tooltip label={t("settings_selected")}>
            <button type="button" className="c-button-link c-button-pill px-2" disabled>
              <Icon name="more-horizontal" />
            </button>
          </Tooltip>
        )}
      </div>

      {/* new items that would be added above the visible ones. no height, so the list does not move */}
      {itemList.pending.value.length > 0 && (
        <div className="position-relative">
          <button
            type="button"
            className="c-button-pill c-pending-items position-absolute start-50 translate-middle-x mt-2 gap-1 align-items-center"
            onClick={showPendingItems}>
            <Icon name="chevron-up" />
            {t("new_articles", {
              count: itemList.pending.value.length + (itemList.pendingGap.value ? "+" : ""),
            })}
          </button>
        </div>
      )}

      <div
        id="item-list-scroll"
        ref={itemListRef}
        className="d-flex flex-column p-2 overflow-auto border-top flex-grow-1 gap-1"
        onScroll={onItemListScroll}>
        {itemList.items.value.map(item =>
          isTwoColumn ? (
            <RowExpandable
              key={item.id}
              item={item}
              selected={itemList.selectedId}
              feedTitle={registry.feedsById.value[item.feed_id]?.title}
              feedIcon={registry.feedsById.value[item.feed_id]?.icon}
              language={settings.values.language.value}
              itemList={itemList}
              registry={registry}
              settings={settings}
              filters={filters}
              handleRef={itemViewRef}
              rowRef={selectedRef}
            />
          ) : (
            <Row
              key={item.id}
              item={item}
              selected={itemList.selectedId}
              feedTitle={registry.feedsById.value[item.feed_id]?.title}
              feedIcon={registry.feedsById.value[item.feed_id]?.icon}
              language={settings.values.language.value}
              rowRef={selectedRef}
            />
          ),
        )}
        {(itemList.hasMore.value || itemList.loading.value) && (
          <div
            ref={spinnerRef}
            className={`text-center my-3 ${!itemList.items.value.length ? "show-delayed" : ""}`}>
            <span className="c-spinner" />
          </div>
        )}
        {/* extra room, so that even the last article can be scrolled out of view */}
        {settings.values.mark_read_on_scroll.value && itemList.items.value.length > 0 && (
          <div className="flex-shrink-0" style={{ flexBasis: "calc(100% + 1rem)" }} />
        )}
      </div>

      {currentFeed.value && registry.feedErrors.value[currentFeed.value.id] && (
        <div className="px-3 py-2 border-top text-danger text-break">
          {registry.feedErrors.value[currentFeed.value.id]}
        </div>
      )}
    </div>
  );
}
