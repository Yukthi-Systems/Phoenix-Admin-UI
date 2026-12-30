/*
 * Copyright (C) 2026 Yukthi Systems Private Limited
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3
 * as published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * version 3 along with this program. If not, see
 * <https://www.gnu.org/licenses/>.
 */

import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { useDebounce } from "@/hooks/useDebounce";

const SHOW_FILTER_FROM = 10;

const SearchBox = ({ value, onChange, placeholder }) => (
  <div className="relative">
    <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      // Enter would submit the policy form around this picker.
      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      placeholder={placeholder}
      aria-label={placeholder}
      className="border-border bg-background text-foreground focus:border-primary focus:ring-primary/20 w-full rounded-md border py-2 pr-3 pl-9 text-sm focus:ring-2 focus:outline-none"
    />
  </div>
);

/** The selected items. Read-only when `onChange` is omitted. */
export const SelectedItems = ({ items, onChange }) => {
  const [filter, setFilter] = useState("");
  const showFilter = items.length >= SHOW_FILTER_FROM;
  const term = showFilter ? filter.trim().toLowerCase() : "";
  const visible = items.filter((item) => item.toLowerCase().includes(term));

  return (
    <div className="border-border space-y-3 rounded-md border p-4 text-left">
      <div className="flex items-center justify-between">
        <h4 className="text-foreground text-sm font-semibold">
          Selected ({items.length})
        </h4>
        {onChange && items.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-destructive text-sm font-medium hover:underline"
          >
            Clear all
          </button>
        )}
      </div>

      {showFilter && (
        <SearchBox
          value={filter}
          onChange={setFilter}
          placeholder="Find in selected..."
        />
      )}

      {visible.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {items.length === 0 ? "Nothing selected." : "No match."}
        </p>
      ) : (
        <ul className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
          {visible.map((item) => (
            <li
              key={item}
              className="border-primary/20 bg-primary/10 text-foreground inline-flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm"
            >
              <span className="truncate" title={item}>
                {item}
              </span>
              {onChange && (
                <button
                  type="button"
                  onClick={() => onChange(items.filter((i) => i !== item))}
                  aria-label={`Remove ${item}`}
                  className="text-muted-foreground hover:text-destructive shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/**
 * Searchable checkbox list for picking many records, with the picked ones
 * listed below. Picks are kept when the search or the source changes.
 *
 * @param {string[]} value - Selected values
 * @param {Function} onChange - Receives the new array of values
 * @param {Array} sourceKey - Identifies the list being shown (query key)
 * @param {Function} fetchPage - (page, query) => { items: [{ value, isDisabled }], totalPages }
 */
const MultiSelectPicker = ({
  label,
  value,
  onChange,
  sourceKey,
  fetchPage,
  enabled = true,
  disabledText = "",
}) => {
  const [search, setSearch] = useState("");
  const [isSelectingAll, setIsSelectingAll] = useState(false);
  const [selectAllError, setSelectAllError] = useState("");
  const query = useDebounce(search.trim(), 300);

  const {
    data,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["multi_select_picker", ...sourceKey, query],
    queryFn: ({ pageParam }) => fetchPage(pageParam, query),
    initialPageParam: 1,
    getNextPageParam: (lastPage, pages) =>
      pages.length < lastPage.totalPages ? pages.length + 1 : undefined,
    enabled,
    staleTime: 1000 * 60,
    refetchOnWindowFocus: false,
  });

  // The list can shift between page requests, so the same item may come twice.
  const items = [
    ...new Map(
      (data?.pages ?? []).flatMap((p) => p.items).map((i) => [i.value, i]),
    ).values(),
  ];
  const selected = new Set(value);

  const toggle = (item) =>
    onChange(
      selected.has(item) ? value.filter((v) => v !== item) : [...value, item],
    );

  // Covers every page of the current search, not only the rows loaded so far.
  const selectAll = async () => {
    setIsSelectingAll(true);
    setSelectAllError("");
    try {
      const found = [];
      let page = 1;
      let totalPages = 1;
      do {
        const result = await fetchPage(page, query);
        found.push(...result.items);
        totalPages = result.totalPages;
        page++;
      } while (page <= totalPages);
      const values = found.filter((i) => !i.isDisabled).map((i) => i.value);
      onChange([...new Set([...value, ...values])]);
    } catch (error) {
      setSelectAllError(`Could not select all: ${error.message}`);
    } finally {
      setIsSelectingAll(false);
    }
  };

  const handleScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (
      scrollHeight - scrollTop - clientHeight < 80 &&
      hasNextPage &&
      !isFetchingNextPage
    ) {
      fetchNextPage();
    }
  };

  const renderList = () => {
    if (!enabled) return disabledText;
    if (isLoading) return "Loading...";
    if (isError) {
      return (
        <>
          Could not load the list.{" "}
          <button
            type="button"
            onClick={() => refetch()}
            className="text-primary font-medium hover:underline"
          >
            Try again
          </button>
        </>
      );
    }
    if (items.length === 0) return query ? "No match." : "Nothing to select.";
    return null;
  };
  const message = renderList();

  return (
    <div className="space-y-4 text-left">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-foreground text-sm font-medium">{label}</span>
          {!message && (
            <button
              type="button"
              onClick={selectAll}
              // The rows still belong to the previous search until it settles.
              disabled={isSelectingAll || search.trim() !== query}
              className="text-primary text-sm font-medium hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSelectingAll
                ? "Selecting..."
                : query
                  ? "Select all matching"
                  : "Select all"}
            </button>
          )}
        </div>
        {enabled && (
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder={`Search ${label.toLowerCase()}...`}
          />
        )}
        {message ? (
          <div className="border-border text-muted-foreground rounded-md border p-4 text-sm">
            {message}
          </div>
        ) : (
          <div
            onScroll={handleScroll}
            className="border-border divide-border/50 max-h-64 divide-y overflow-y-auto rounded-md border"
          >
            {items.map((item) => (
              <label
                key={item.value}
                className={`flex items-center gap-3 px-4 py-2 text-sm ${
                  item.isDisabled
                    ? "text-muted-foreground cursor-not-allowed opacity-60"
                    : "text-foreground hover:bg-primary/10 cursor-pointer"
                }`}
              >
                <input
                  type="checkbox"
                  checked={selected.has(item.value)}
                  disabled={item.isDisabled || isSelectingAll}
                  onChange={() => toggle(item.value)}
                />
                <span className="truncate">{item.value}</span>
                {item.isDisabled && <span>(disabled)</span>}
              </label>
            ))}
            {hasNextPage && (
              <button
                type="button"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="text-primary w-full px-4 py-2 text-sm font-medium hover:underline"
              >
                {isFetchingNextPage ? "Loading..." : "Load more"}
              </button>
            )}
          </div>
        )}
        {selectAllError && (
          <p className="text-destructive text-sm">{selectAllError}</p>
        )}
      </div>

      <SelectedItems items={value} onChange={onChange} />
    </div>
  );
};

export default MultiSelectPicker;
